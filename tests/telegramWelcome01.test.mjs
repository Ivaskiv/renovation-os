import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWebhookHandler, runSetup } from '../supabase/functions/telegram-bot/core.ts'
import { welcome, langOf, greeting, keyboard, ownerSummary, ASSISTANT } from '../supabase/functions/telegram-bot/welcome.ts'

const settings = { secret: 's', miniAppUrl: 'https://example.com/app' }
const req = body => new Request('https://x/webhook', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 's' }, body: JSON.stringify(body) })
const start = (id, lang = 'uk', first = 'Віра') => ({ update_id: id, message: { text: '/start', chat: { id: 7, type: 'private' }, from: { id: 7, first_name: first, language_code: lang } } })
const digest = { company: 'VIRASRO', date: '2026-12-29', overdue: [{ number: '1', project: 'Byt', amount_cents: 1240000, due_on: '2026-12-20' }], due_soon: [], waiting_approval: [], crew_today: [{ project: 'Byt', people: 'Oleh, Petr' }], no_crew: [], idle: [] }
const evening = new Date('2026-12-29T18:00:00+01:00')

test('the assistant is Рулетка in Ukrainian and Metrinka in Czech; language comes from Telegram', () => {
  assert.equal(ASSISTANT.ua, 'Рулетка'); assert.equal(langOf('cs'), 'cz'); assert.equal(langOf('sk'), 'cz'); assert.equal(langOf('uk'), 'ua'); assert.equal(langOf(undefined), 'ua')
  assert.equal(greeting('ua', evening), 'Добрий вечір'); assert.equal(greeting('cz', new Date('2026-12-29T08:00:00+01:00')), 'Dobré ráno')
})

test('owner: greeting by name, the day in a few lines, open + digest buttons', () => {
  const w = welcome('ua', { role: 'owner', company: 'VIRASRO', active: 2 }, 'Віра', evening, digest)
  assert.match(w.text, /^Добрий вечір, Віра 👋\nЯ Рулетка — помічниця VIRASRO\./)
  assert.match(w.text, /В роботі: 2 об’єкти/); assert.match(w.text, /на об’єктах: 2/); assert.match(w.text, /Прострочено: 1 рахунок · 12 400 Kč/)
  assert.deepEqual(keyboard(w, 'https://a/').inline_keyboard[0].map(b => b.web_app ? 'app' : b.callback_data), ['app', 'w:today'])
  assert.match(ownerSummary('ua', 0, { ...digest, overdue: [], crew_today: [] }).join('\n'), /Нічого не горить/)
})

test('worker: next shift (today / tomorrow / date) and the schedule button; Czech too', () => {
  const who = d => ({ role: 'worker', name: 'Петро', company: 'VIRASRO', today: '2026-12-29', next: d ? { date: d, project: 'brukivka', address: 'Praha 9' } : null })
  assert.match(welcome('ua', who('2026-12-30'), '', evening).text, /Наступна зміна — завтра: brukivka, Praha 9/)
  assert.match(welcome('ua', who('2027-01-05'), '', evening).text, /— 5\. 1\.: brukivka/)
  assert.match(welcome('ua', who(null), '', evening).text, /Найближчих змін поки немає/)
  assert.match(welcome('cz', who('2026-12-29'), '', evening).text, /Jsem Metrinka z firmy VIRASRO[\s\S]*Další směna — dnes/)
  const kb = keyboard(welcome('ua', who(null), '', evening), null).inline_keyboard
  assert.equal(kb.length, 1, 'no app URL → no dead schedule button; the shift buttons stay')
  assert.deepEqual(kb[0].map(b => b.callback_data), ['s:start', 's:end'])
})

test('webhook: owner gets the summary and the menu button; the buttons answer', async () => {
  const calls = []
  const store = { consumeLink: async () => null, unlink: async () => 0, digest: async () => [digest], whoami: async () => ({ role: 'owner', company: 'VIRASRO', active: 1 }) }
  const h = createWebhookHandler(settings, async (method, body) => calls.push({ method, body }), store)
  await h(req(start(1)))
  assert.deepEqual(calls.map(c => c.method), ['setChatMenuButton', 'sendMessage'])
  assert.match(calls[1].body.text, /Рулетка — помічниця VIRASRO/)
  await h(req({ update_id: 2, callback_query: { id: 'q', data: 'w:today', from: { language_code: 'uk' }, message: { message_id: 5, chat: { id: 7, type: 'private' } } } }))
  assert.match(calls.at(-1).body.text, /Прострочені рахунки/)
  const stranger = createWebhookHandler(settings, async (method, body) => calls.push({ method, body }), { ...store, whoami: async () => null })
  await stranger(req({ update_id: 3, callback_query: { id: 'q', data: 'w:worker', from: { language_code: 'cs' }, message: { message_id: 6, chat: { id: 8, type: 'private' } } } }))
  assert.match(calls.at(-1).body.text, /pozvánku/)
  await stranger(req(start(4, 'cs', 'Jan')))
  assert.match(calls.at(-1).body.text, /Ahoj, Jan! Jsem Metrinka/)
})

test('setup also writes the bot profile and command menu in both languages', async () => {
  const calls = []
  const api = async (m, b = {}) => { calls.push([m, b]); return m === 'getMe' ? { ok: true, result: { username: 'x' } } : { ok: true, result: {} } }
  const r = await runSetup({ api, selfUrl: 'u', secret: 's', app: null })
  assert.equal(r.profile, 'ok')
  assert.ok(calls.some(([m, b]) => m === 'setMyDescription' && b.language_code === 'cs' && /Metrinka/.test(b.description)))
  assert.ok(calls.some(([m, b]) => m === 'setMyCommands' && !b.language_code && b.commands.some(c => c.command === 'today')))
})
