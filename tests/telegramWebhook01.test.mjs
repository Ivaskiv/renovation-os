import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWebhookHandler, createTelegramCall, createNotifier, formatEvent, formatDigest, TelegramError } from '../supabase/functions/telegram-bot/core.ts'

const settings = { secret: 'test-secret', miniAppUrl: 'https://example.com/app' }
const update = (id, text, type = 'private') => ({ update_id: id, message: { text, chat: { id: 123, type } } })
const request = (body, secret = 'test-secret') => new Request('https://localhost/webhook', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify(body) })
const digest = { company: 'VIRASRO', date: '2026-12-14', overdue: [{ number: '2026-0001', project: 'Byt', amount_cents: 9340000, due_on: '2026-12-10' }], due_soon: [], waiting_approval: [], crew_today: [{ project: 'Byt', people: 'Oleh, Petr' }], no_crew: ['Dům'], idle: ['Ivan'] }
const store = (o = {}) => ({ consumeLink: async code => code === 'a'.repeat(32) ? 'VIRASRO' : null, unlink: async () => 1, digest: async () => [digest], ...o })

test('plain start explains how to link and sets the Mini App menu', async () => {
  const calls = []; const handler = createWebhookHandler(settings, async (method, body) => calls.push({ method, body }), store())
  assert.equal((await handler(request(update(1, '/start')))).status, 200)
  assert.deepEqual(calls.map(x => x.method), ['setChatMenuButton', 'sendMessage', 'sendMessage'])
  assert.match(calls[1].body.text, /Підключити Telegram/)
  assert.equal(calls[0].body.menu_button.type, 'web_app')
  assert.match(calls[2].body.reply_markup.inline_keyboard[0][0].web_app.url, /^https:\/\//)
  assert.doesNotMatch(JSON.stringify(calls), /Тестова компанія/)
})
test('link code binds the chat once; a wrong or expired code is refused', async () => {
  const calls = []; const handler = createWebhookHandler(settings, async (method, body) => calls.push({ method, body }), store())
  await handler(request(update(2, '/start link_' + 'a'.repeat(32))))
  assert.ok(calls.some(c => /^Підключено: VIRASRO/.test(c.body.text ?? '')))
  assert.ok(calls.at(-1).body.reply_markup.inline_keyboard[0][0].web_app, 'after linking the owner gets the app button')
  await handler(request(update(3, '/start link_' + 'b'.repeat(32))))
  assert.match(calls.at(-1).body.text, /недійсне або застаріло/)
})
test('link codes are accepted only in private chats', async () => {
  let consumed = 0; const calls = []
  const handler = createWebhookHandler(settings, async (method, body) => calls.push({ method, body }), store({ consumeLink: async () => { consumed++; return 'X' } }))
  await handler(request(update(4, '/start link_' + 'a'.repeat(32), 'group')))
  assert.equal(consumed, 0)
})
test('today sends the digest, stop unlinks', async () => {
  const calls = []; const handler = createWebhookHandler(settings, async (method, body) => calls.push({ method, body }), store())
  await handler(request(update(5, 'Сьогодні')))
  assert.match(calls.at(-1).body.text, /Прострочені рахунки/); assert.match(calls.at(-1).body.text, /93 400 Kč/)
  await handler(request(update(6, '/stop')))
  assert.match(calls.at(-1).body.text, /відключено/)
})
test('wrong or missing secret is rejected before processing', async () => {
  let count = 0; const handler = createWebhookHandler(settings, async () => count++, store())
  assert.equal((await handler(request(update(7, '/start'), 'wrong'))).status, 401)
  assert.equal((await handler(new Request('https://localhost/webhook', { method: 'POST', body: '{}' }))).status, 401)
  assert.equal(count, 0)
})
test('same update id, including concurrent duplicates, is answered once per instance', async () => {
  let count = 0; const handler = createWebhookHandler(settings, async () => { count++; await new Promise(resolve => setTimeout(resolve, 5)) }, store())
  const results = await Promise.all([handler(request(update(8, 'hello'))), handler(request(update(8, 'hello')))])
  assert.deepEqual(results.map(x => x.status), [200, 200]); await handler(request(update(8, 'hello'))); assert.equal(count, 1)
})
test('failed delivery can be retried and Telegram failures are not swallowed', async () => {
  let calls = 0; const handler = createWebhookHandler(settings, async () => { if (++calls === 1) throw Error() }, store())
  assert.equal((await handler(request(update(9, 'hello')))).status, 502); assert.equal((await handler(request(update(9, 'hello')))).status, 200)
  const call = createTelegramCall('secret', async () => new Response(JSON.stringify({ ok: false }), { status: 200 })); await assert.rejects(call('sendMessage', {}))
})

test('events are formatted for the owner; unknown kinds are not sent raw', () => {
  assert.match(formatEvent('lifecycle.approve', { name: 'Byt', version: 2, price_cents: 23350000 }), /погодив кошторис v2 — 233 500 Kč/)
  assert.match(formatEvent('invoice.issued', { name: 'Byt', number: '2026-0001', amount_cents: 9340000, due_on: '2026-12-26' }), /до 26\. 12\./)
  assert.equal(formatEvent('something.else', {}), null)
  assert.match(formatDigest([]), /не підключено/)
  assert.match(formatDigest([{ ...digest, overdue: [], crew_today: [], no_crew: [], idle: [] }]), /без сигналів/)
})

test('notifier: secret required, marks events only after delivery, blocked chats do not hold the queue', async () => {
  const marked = []; const sent = []
  const events = [{ event_id: 1, chat_id: 10, kind: 'invoice.paid', payload: { name: 'Byt', number: '2026-0001', amount_cents: 100 }, created_at: '' }, { event_id: 1, chat_id: 11, kind: 'invoice.paid', payload: { name: 'Byt', number: '2026-0001', amount_cents: 100 }, created_at: '' }, { event_id: 2, chat_id: 10, kind: 'lifecycle.start', payload: { name: 'Dům' }, created_at: '' }, { event_id: 3, chat_id: 10, kind: 'unknown', payload: {}, created_at: '' }]
  const ns = { pending: async () => events, markNotified: async ids => marked.push(...ids), linkedChats: async () => [10], digest: async () => [digest] }
  const call = async (method, body) => { if (body.chat_id === 11) throw new TelegramError(403); if (body.text.startsWith('🔨')) throw new TelegramError(500); sent.push(body) }
  const n = createNotifier('cron', call, ns)
  assert.equal((await n(new Request('https://x/notify', { method: 'POST', body: '{}' }))).status, 401)
  const res = await (await n(new Request('https://x/notify', { method: 'POST', headers: { 'x-cron-secret': 'cron' }, body: '{"mode":"events"}' }))).json()
  assert.deepEqual(marked, [1, 3]); assert.equal(res.failed, 1)
  const d = await (await n(new Request('https://x/notify', { method: 'POST', headers: { 'x-cron-secret': 'cron' }, body: '{"mode":"digest"}' }))).json()
  assert.equal(d.sent, 1)
})
