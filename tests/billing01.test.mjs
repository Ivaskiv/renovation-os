import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { createBillingHandler, verifyStripeSignature, subscriptionSnapshot, TEST_AMOUNT_CENTS } from '../supabase/functions/billing/core.ts'

const T = '11111111-1111-4111-8111-111111111111'
const settings = { webhookSecret: 'whsec_test', appUrl: 'https://app.example.com/#projects', prices: { START: 'price_s', PRO: 'price_p', BUSINESS: 'price_b' } }
const NOW = 1_800_000_000_000
const sign = (body, t = NOW / 1000, secret = 'whsec_test') => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`
const hook = (event, header) => { const body = JSON.stringify(event); return new Request('https://x/functions/v1/billing/webhook', { method: 'POST', headers: { 'Stripe-Signature': header ?? sign(body) }, body }) }
const call = (path, body, token = 'tok') => new Request(`https://x/functions/v1/billing/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })

function deps(o = {}) {
  const log = { stripe: [], tests: [], updates: [], applied: [], events: [], customers: [] }
  const d = {
    authenticate: async t => t === 'tok' ? 'user-1' : null,
    isOwner: async () => true,
    isDeveloper: async () => false,
    activeProjects: async () => 2,
    readSubscription: async () => null,
    saveCustomer: async (tenant, c) => { log.customers.push([tenant, c]) },
    applySubscription: async s => { log.applied.push(s); return true },
    createTestPayment: async p => { log.tests.push(p) },
    updateTestPayment: async (s, p) => { log.updates.push([s, p]) },
    seenEvent: async id => log.events.some(e => e[0] === id),
    recordEvent: async (id, type, tenant) => { log.events.push([id, type, tenant]) },
    stripe: async (method, path, params, key) => {
      log.stripe.push({ method, path, params, key })
      if (path === '/v1/customers') return { id: 'cus_1' }
      if (path === '/v1/checkout/sessions') return { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }
      if (path === '/v1/refunds') return { id: 're_1', status: 'succeeded' }
      if (path.startsWith('/v1/subscriptions/') && method === 'GET') return { items: { data: [{ id: 'si_1' }] } }
      return {}
    },
    now: () => NOW,
    ...o,
  }
  return { d, log }
}

test('signature: valid, wrong secret, stale timestamp, missing header', async () => {
  const body = '{"a":1}'
  assert.equal(await verifyStripeSignature(body, sign(body), 'whsec_test', NOW / 1000), true)
  assert.equal(await verifyStripeSignature(body, sign(body, NOW / 1000, 'other'), 'whsec_test', NOW / 1000), false)
  assert.equal(await verifyStripeSignature(body, sign(body, NOW / 1000 - 301), 'whsec_test', NOW / 1000), false)
  assert.equal(await verifyStripeSignature(body, null, 'whsec_test', NOW / 1000), false)
  assert.equal(await verifyStripeSignature('{"a":2}', sign(body), 'whsec_test', NOW / 1000), false)
})

test('checkout refuses anonymous, foreign tenant, bad plan; test payment only for the developer', async () => {
  const { d } = deps(); const h = createBillingHandler(settings, d)
  assert.equal((await h(call('checkout', { tenantId: T, plan: 'PRO' }, 'bad'))).status, 401)
  assert.equal((await h(call('checkout', { tenantId: T, plan: 'GOLD' }))).status, 400)
  assert.equal((await createBillingHandler(settings, deps({ isOwner: async () => false }).d)(call('checkout', { tenantId: T, plan: 'PRO' }))).status, 403)
  const r = await h(call('checkout', { tenantId: T, plan: 'PRO', test: true }))
  assert.equal(r.status, 403); assert.equal((await r.json()).error, 'developer_only')
})

test('developer test payment: 15 Kč one-off checkout, recorded as pending', async () => {
  const { d, log } = deps({ isDeveloper: async () => true }); const h = createBillingHandler(settings, d)
  const r = await h(call('checkout', { tenantId: T, plan: 'BUSINESS', test: true }))
  assert.equal(r.status, 200); assert.match((await r.json()).url, /^https:\/\/checkout\.stripe\.com\//)
  const s = log.stripe[0].params
  assert.equal(s.mode, 'payment'); assert.equal(s['line_items[0][price_data][unit_amount]'], String(TEST_AMOUNT_CENTS)); assert.equal(TEST_AMOUNT_CENTS, 1500)
  assert.equal(s['line_items[0][price_data][currency]'], 'czk'); assert.equal(s['metadata[kind]'], 'dev_test')
  assert.equal(s.success_url, 'https://app.example.com/?billing=test-return')
  assert.deepEqual(log.tests[0], { tenantId: T, userId: 'user-1', plan: 'BUSINESS', amount: 1500, session: 'cs_1' })
})

test('paid checkout: new customer, subscription mode with tenant metadata; over the plan limit is refused', async () => {
  const { d, log } = deps(); const h = createBillingHandler(settings, d)
  assert.equal((await h(call('checkout', { tenantId: T, plan: 'PRO' }))).status, 200)
  assert.deepEqual(log.customers[0], [T, 'cus_1'])
  const s = log.stripe.find(x => x.path === '/v1/checkout/sessions').params
  assert.equal(s.mode, 'subscription'); assert.equal(s['line_items[0][price]'], 'price_p'); assert.equal(s['subscription_data[metadata][tenant_id]'], T)
  const over = await h(call('checkout', { tenantId: T, plan: 'START' }))
  assert.equal(over.status, 409); assert.deepEqual(await over.json(), { error: 'over_limit', active: 2, limit: 1 })
})

test('live subscription changes plan in place instead of a second checkout', async () => {
  const { d, log } = deps({ readSubscription: async () => ({ customer: 'cus_1', subscription: 'sub_1', status: 'active' }) })
  const r = await createBillingHandler(settings, d)(call('checkout', { tenantId: T, plan: 'BUSINESS' }))
  assert.deepEqual(await r.json(), { changed: true })
  const upd = log.stripe.find(x => x.method === 'POST' && x.path === '/v1/subscriptions/sub_1')
  assert.equal(upd.params['items[0][id]'], 'si_1'); assert.equal(upd.params['items[0][price]'], 'price_b')
  assert.ok(!log.stripe.some(x => x.path === '/v1/checkout/sessions'))
})

test('webhook: bad signature is rejected and nothing is written', async () => {
  const { d, log } = deps(); const h = createBillingHandler(settings, d)
  const r = await h(hook({ id: 'evt_1', type: 'checkout.session.completed', data: { object: {} } }, 't=1,v1=00'))
  assert.equal(r.status, 400); assert.equal(log.events.length, 0)
})

test('webhook: paid developer test is refunded automatically, once', async () => {
  const { d, log } = deps(); const h = createBillingHandler(settings, d)
  const ev = { id: 'evt_t', type: 'checkout.session.completed', created: 10, data: { object: { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', metadata: { kind: 'dev_test', tenant_id: T } } } }
  assert.equal((await h(hook(ev))).status, 200)
  const refund = log.stripe.find(x => x.path === '/v1/refunds')
  assert.equal(refund.params.payment_intent, 'pi_1'); assert.equal(refund.key, 'refund-cs_1')
  assert.deepEqual(log.updates.map(u => u[1].status), ['paid', 'refunded'])
  await h(hook(ev))
  assert.equal(log.stripe.filter(x => x.path === '/v1/refunds').length, 1)
  assert.deepEqual(log.events, [['evt_t', 'checkout.session.completed', T]])
})

test('webhook: refund failure is visible, not silent', async () => {
  const { d, log } = deps({ stripe: async () => { throw new Error('down') } })
  await createBillingHandler(settings, d)(hook({ id: 'evt_f', type: 'checkout.session.completed', data: { object: { id: 'cs_2', payment_status: 'paid', payment_intent: 'pi_2', metadata: { kind: 'dev_test', tenant_id: T } } } }))
  assert.equal(log.updates.at(-1)[1].status, 'refund_failed')
})

test('webhook: subscription plan comes from the price, deleted means canceled, processing errors make Stripe retry', async () => {
  const { d, log } = deps(); const h = createBillingHandler(settings, d)
  const sub = { id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, metadata: { tenant_id: T, plan: 'START' }, items: { data: [{ price: { id: 'price_b' }, current_period_end: 1_800_100_000 }] } }
  await h(hook({ id: 'evt_s1', type: 'customer.subscription.updated', created: 20, data: { object: sub } }))
  assert.equal(log.applied[0].plan, 'BUSINESS'); assert.equal(log.applied[0].eventAt, 20); assert.match(log.applied[0].periodEnd, /^2027-/)
  await h(hook({ id: 'evt_s2', type: 'customer.subscription.deleted', created: 30, data: { object: sub } }))
  assert.equal(log.applied[1].status, 'canceled')
  const failing = createBillingHandler(settings, deps({ applySubscription: async () => { throw new Error('db') } }).d)
  assert.equal((await failing(hook({ id: 'evt_s3', type: 'customer.subscription.updated', created: 40, data: { object: sub } }))).status, 500)
})

test('snapshot ignores events without a valid tenant', () => {
  assert.equal(subscriptionSnapshot(settings, { id: 'sub', metadata: {} }, 1, null), null)
  assert.equal(subscriptionSnapshot(settings, { id: 'sub', metadata: { tenant_id: 'x' } }, 1, null), null)
})

test('Telegram tells the owner about plan payment state in one line', async () => {
  const { formatEvent } = await import('../supabase/functions/telegram-bot/core.ts')
  assert.match(formatEvent('billing.subscription', { plan: 'PRO', status: 'active', period_end: '2027-01-19T10:00:00Z' }), /Тариф PRO: оплачено, діє до 19\. 1\./)
  assert.match(formatEvent('billing.subscription', { plan: 'PRO', status: 'past_due' }), /не пройшла/)
  assert.equal(formatEvent('billing.subscription', { plan: 'PRO', status: 'incomplete' }), null)
})
