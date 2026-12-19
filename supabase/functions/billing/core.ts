/* BILLING-01: Stripe checkout, customer portal and webhook in one function (one event stream, no SDK).
   Routes: POST …/billing/checkout · POST …/billing/portal · POST …/billing/webhook (Stripe only, signed).
   The client never decides payment state: only verified webhook events change the database. */

export type Plan = 'START' | 'PRO' | 'BUSINESS'
export const PLANS: Plan[] = ['START', 'PRO', 'BUSINESS']
export const PLAN_LIMIT: Record<Plan, number | null> = { START: 1, PRO: 10, BUSINESS: null }
export const TEST_AMOUNT_CENTS = 1500 // Stripe minimum charge for CZK is 15.00 Kč

export type Settings = { webhookSecret: string; appUrl: string; prices: Partial<Record<Plan, string>>; toleranceSec?: number }
export type Subscription = { tenantId: string; customer: string | null; subscription: string | null; plan: Plan | null; status: string; periodEnd: string | null; cancel: boolean; eventAt: number }
export type Deps = {
  authenticate: (token: string) => Promise<string | null>
  isOwner: (token: string, tenantId: string) => Promise<boolean>
  isDeveloper: (tenantId: string, userId: string) => Promise<boolean>
  activeProjects: (tenantId: string) => Promise<number>
  readSubscription: (tenantId: string) => Promise<{ customer: string | null; subscription: string | null; status: string } | null>
  saveCustomer: (tenantId: string, customer: string) => Promise<void>
  applySubscription: (s: Subscription) => Promise<boolean>
  createTestPayment: (p: { tenantId: string; userId: string; plan: Plan; amount: number; session: string }) => Promise<void>
  updateTestPayment: (session: string, patch: { status: string; paymentIntent?: string | null; refund?: string | null }) => Promise<void>
  seenEvent: (id: string) => Promise<boolean>
  recordEvent: (id: string, type: string, tenantId: string | null) => Promise<void>
  stripe: (method: 'GET' | 'POST', path: string, params?: Record<string, string>, idempotencyKey?: string) => Promise<Record<string, unknown>>
  now?: () => number
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }
const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: cors })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isPlan = (v: unknown): v is Plan => typeof v === 'string' && (PLANS as string[]).includes(v)
const str = (v: unknown) => typeof v === 'string' && v ? v : null
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}

/* Stripe-Signature: t=<unix>,v1=<hex hmac sha256 of "t.payload">; several v1 allowed (secret rotation). */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, nowSec: number, toleranceSec = 300): Promise<boolean> {
  if (!header || !secret) return false
  const parts = header.split(',').map(p => p.trim().split('='))
  const t = Number(parts.find(([k]) => k === 't')?.[1]), sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v ?? '')
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowSec - t) > toleranceSec) return false
  const enc = new TextEncoder(), key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)))
  const expected = [...mac].map(b => b.toString(16).padStart(2, '0')).join('')
  return sigs.some(s => s.length === expected.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0)
}

export function planOfPrice(prices: Settings['prices'], priceId: string | null): Plan | null {
  return priceId ? (PLANS.find(p => prices[p] === priceId) ?? null) : null
}

/* Stripe API 2025+: current_period_end lives on subscription items; older versions keep it on the subscription. */
export function subscriptionSnapshot(settings: Settings, sub: Record<string, unknown>, eventAt: number, fallbackTenant: string | null): Subscription | null {
  const meta = obj(sub.metadata), item = obj((obj(sub.items).data as unknown[] | undefined)?.[0])
  const tenantId = str(meta.tenant_id) ?? fallbackTenant
  if (!tenantId || !uuid.test(tenantId)) return null
  const price = str(obj(item.price).id), end = Number(item.current_period_end ?? sub.current_period_end)
  return { tenantId, customer: str(sub.customer), subscription: str(sub.id), plan: planOfPrice(settings.prices, price) ?? (isPlan(meta.plan) ? meta.plan : null), status: str(sub.status) ?? 'incomplete', periodEnd: Number.isFinite(end) && end > 0 ? new Date(end * 1000).toISOString() : null, cancel: sub.cancel_at_period_end === true, eventAt }
}

export function createBillingHandler(settings: Settings, deps: Deps) {
  const now = deps.now ?? (() => Date.now())
  const back = (state: string) => `${settings.appUrl.replace(/[?#].*$/, '')}?billing=${state}`

  async function checkout(request: Request) {
    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const user = token ? await deps.authenticate(token) : null
    if (!user) return json(401, { error: 'unauthorized' })
    const body = obj(await request.json().catch(() => null)), tenantId = str(body.tenantId), plan = body.plan, test = body.test === true
    if (!tenantId || !uuid.test(tenantId) || !isPlan(plan)) return json(400, { error: 'invalid_request' })
    if (!await deps.isOwner(token, tenantId)) return json(403, { error: 'forbidden' })
    if (test) {
      if (!await deps.isDeveloper(tenantId, user)) return json(403, { error: 'developer_only' })
      const session = await deps.stripe('POST', '/v1/checkout/sessions', {
        mode: 'payment', 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'czk', 'line_items[0][price_data][unit_amount]': String(TEST_AMOUNT_CENTS),
        'line_items[0][price_data][product_data][name]': `RENOVATION OS · test ${plan}`, client_reference_id: tenantId,
        'metadata[kind]': 'dev_test', 'metadata[tenant_id]': tenantId, 'metadata[user_id]': user, 'metadata[plan]': plan,
        'payment_intent_data[metadata][kind]': 'dev_test', 'payment_intent_data[metadata][tenant_id]': tenantId,
        success_url: back('test-return'), cancel_url: back('cancel'),
      })
      const id = str(session.id), url = str(session.url)
      if (!id || !url) return json(502, { error: 'stripe_error' })
      await deps.createTestPayment({ tenantId, userId: user, plan, amount: TEST_AMOUNT_CENTS, session: id })
      return json(200, { url })
    }
    const price = settings.prices[plan]
    if (!price) return json(503, { error: 'price_not_configured' })
    const limit = PLAN_LIMIT[plan], active = await deps.activeProjects(tenantId)
    if (limit !== null && active > limit) return json(409, { error: 'over_limit', active, limit })
    const current = await deps.readSubscription(tenantId)
    if (current?.subscription && ['active', 'trialing', 'past_due'].includes(current.status)) {
      // Change of plan on a live subscription: switch the single item's price, Stripe prorates.
      const sub = await deps.stripe('GET', `/v1/subscriptions/${current.subscription}`)
      const itemId = str(obj((obj(sub.items).data as unknown[] | undefined)?.[0]).id)
      if (!itemId) return json(502, { error: 'stripe_error' })
      await deps.stripe('POST', `/v1/subscriptions/${current.subscription}`, { 'items[0][id]': itemId, 'items[0][price]': price, proration_behavior: 'create_prorations', 'metadata[plan]': plan, 'metadata[tenant_id]': tenantId }, `plan-${current.subscription}-${plan}-${Math.floor(now() / 60000)}`)
      return json(200, { changed: true })
    }
    let customer = current?.customer ?? null
    if (!customer) {
      const created = await deps.stripe('POST', '/v1/customers', { 'metadata[tenant_id]': tenantId }, `customer-${tenantId}`)
      customer = str(created.id)
      if (!customer) return json(502, { error: 'stripe_error' })
      await deps.saveCustomer(tenantId, customer)
    }
    const session = await deps.stripe('POST', '/v1/checkout/sessions', {
      mode: 'subscription', customer, client_reference_id: tenantId, 'line_items[0][price]': price, 'line_items[0][quantity]': '1',
      'metadata[kind]': 'subscription', 'metadata[tenant_id]': tenantId, 'metadata[plan]': plan,
      'subscription_data[metadata][tenant_id]': tenantId, 'subscription_data[metadata][plan]': plan,
      success_url: back('return'), cancel_url: back('cancel'),
    })
    const url = str(session.url)
    return url ? json(200, { url }) : json(502, { error: 'stripe_error' })
  }

  async function portal(request: Request) {
    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const user = token ? await deps.authenticate(token) : null
    if (!user) return json(401, { error: 'unauthorized' })
    const tenantId = str(obj(await request.json().catch(() => null)).tenantId)
    if (!tenantId || !uuid.test(tenantId)) return json(400, { error: 'invalid_request' })
    if (!await deps.isOwner(token, tenantId)) return json(403, { error: 'forbidden' })
    const current = await deps.readSubscription(tenantId)
    if (!current?.customer) return json(409, { error: 'no_customer' })
    const session = await deps.stripe('POST', '/v1/billing_portal/sessions', { customer: current.customer, return_url: back('portal') })
    const url = str(session.url)
    return url ? json(200, { url }) : json(502, { error: 'stripe_error' })
  }

  async function webhook(request: Request) {
    const payload = await request.text()
    if (!await verifyStripeSignature(payload, request.headers.get('Stripe-Signature'), settings.webhookSecret, Math.floor(now() / 1000), settings.toleranceSec)) return json(400, { error: 'bad_signature' })
    const event = obj(JSON.parse(payload)), id = str(event.id), type = str(event.type) ?? '', data = obj(obj(event.data).object), eventAt = Number(event.created) || 0
    if (!id) return json(400, { error: 'invalid_event' })
    if (await deps.seenEvent(id)) return json(200, { received: true, duplicate: true })
    let tenant: string | null = null
    if (type === 'checkout.session.completed' || type === 'checkout.session.expired') {
      const meta = obj(data.metadata), session = str(data.id)
      tenant = str(meta.tenant_id)
      if (meta.kind === 'dev_test' && session) {
        if (type === 'checkout.session.expired') await deps.updateTestPayment(session, { status: 'expired' })
        else if (data.payment_status === 'paid') {
          const intent = str(data.payment_intent)
          await deps.updateTestPayment(session, { status: 'paid', paymentIntent: intent })
          try {
            // Developer test: money goes back automatically. Idempotency key makes a Stripe retry safe.
            const refund = await deps.stripe('POST', '/v1/refunds', { payment_intent: intent ?? '', reason: 'requested_by_customer', 'metadata[kind]': 'dev_test' }, `refund-${session}`)
            await deps.updateTestPayment(session, { status: str(refund.status) === 'failed' ? 'refund_failed' : 'refunded', paymentIntent: intent, refund: str(refund.id) })
          } catch { await deps.updateTestPayment(session, { status: 'refund_failed', paymentIntent: intent }) }
        }
      } else if (meta.kind === 'subscription' && tenant && str(data.customer)) await deps.saveCustomer(tenant, str(data.customer)!)
    } else if (type.startsWith('customer.subscription.')) {
      const snap = subscriptionSnapshot(settings, data, eventAt, null)
      if (snap) {
        tenant = snap.tenantId
        if (type === 'customer.subscription.deleted') snap.status = 'canceled'
        await deps.applySubscription(snap)
      }
    }
    // Recorded only after successful processing: a failure returns 500 and Stripe retries the whole event.
    await deps.recordEvent(id, type, tenant && uuid.test(tenant) ? tenant : null)
    return json(200, { received: true })
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })
    const path = new URL(request.url).pathname
    try {
      if (path.endsWith('/webhook')) return await webhook(request)
      if (path.endsWith('/checkout')) return await checkout(request)
      if (path.endsWith('/portal')) return await portal(request)
      return json(404, { error: 'not_found' })
    } catch { return json(500, { error: 'billing_unavailable' }) }
  }
}
