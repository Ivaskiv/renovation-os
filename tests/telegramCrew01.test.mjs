import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createWebhookHandler, createNotifier, formatEvening, CREW_TEXT } from '../supabase/functions/telegram-bot/core.ts'

const settings = { secret: 's', miniAppUrl: '' }
const req = body => new Request('https://localhost/webhook', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 's' }, body: JSON.stringify(body) })
const text = (id, t) => ({ update_id: id, message: { text: t, chat: { id: 77, type: 'private' }, from: { id: 77 } } })
const contact = (id, phone, userId = 77) => ({ update_id: id, message: { chat: { id: 77, type: 'private' }, from: { id: 77 }, contact: { phone_number: phone, user_id: userId } } })
const CODE = 'c'.repeat(32)
function store(o = {}) {
  const log = []
  return { log, consumeLink: async () => null, unlink: async () => 0, digest: async () => [],
    claimInvite: async (code, chat) => { log.push(['claim', code, chat]); return code === CODE ? { name: 'Олег', company: 'VIRASRO' } : null },
    confirmContact: async (chat, phone) => { log.push(['confirm', chat, phone]); return phone.replace(/\D/g, '').endsWith('777123456') ? { status: 'linked', name: 'Олег', company: 'VIRASRO' } : { status: 'mismatch' } },
    unlinkCrew: async () => 1, ...o }
}

test('invite link asks to share the phone with a request_contact button', async () => {
  const calls = [], s = store(), h = createWebhookHandler(settings, async (m, b) => calls.push({ m, b }), s)
  await h(req(text(1, '/start inv_' + CODE)))
  assert.deepEqual(s.log[0], ['claim', CODE, 77])
  assert.match(calls[0].b.text, /Вітаю, Олег! Це бот компанії VIRASRO/)
  assert.equal(calls[0].b.reply_markup.keyboard[0][0].request_contact, true)
  await h(req(text(2, '/start inv_' + 'd'.repeat(32))))
  assert.equal(calls[1].b.text, CREW_TEXT.invalid)
})

test('own contact with the matching number links; mismatch and foreign contacts are refused', async () => {
  const calls = [], s = store(), h = createWebhookHandler(settings, async (m, b) => calls.push({ m, b }), s)
  await h(req(contact(3, '+420 777 123 456')))
  const linked = calls.find(c => /Готово, Олег! Ви підключені до VIRASRO/.test(c.b.text ?? ''))
  assert.ok(linked); assert.equal(linked.b.reply_markup.remove_keyboard, true)
  assert.equal(calls.at(-1).b.reply_markup.inline_keyboard[0][0].text, '📱 Мій графік', 'a linked worker gets the app button')
  await h(req(contact(4, '+420 600 000 000')))
  assert.equal(calls.at(-1).b.text, CREW_TEXT.mismatch)
  await h(req(contact(5, '+420 777 123 456', 99)))
  assert.equal(calls.at(-1).b.text, CREW_TEXT.foreign)
  assert.equal(s.log.filter(x => x[0] === 'confirm').length, 2, 'a foreign contact never reaches the database')
})

test('/stop unlinks the owner and the worker chat', async () => {
  const calls = [], h = createWebhookHandler(settings, async (m, b) => calls.push({ m, b }), store())
  await h(req(text(6, '/stop')))
  assert.match(calls.at(-1).b.text, /Сповіщення відключено/)
})

test('evening: one message per chat with object, address and note; crew mode sends them', async () => {
  const rows = [{ chat_id: 1, member_name: 'Олег', company: 'V', work_date: '2026-12-28', project_name: 'Fasáda Čakovice', project_address: 'Čakovice 12', note: 'ключі в сусіда' },
    { chat_id: 2, member_name: 'Іван', company: 'V', work_date: '2026-12-28', project_name: 'brukivka', project_address: null, note: null }]
  const m = formatEvening(rows)
  assert.equal(m.size, 2)
  assert.equal(m.get(1), 'Олег, завтра (28. 12.):\n🏗 Fasáda Čakovice\n📍 Čakovice 12\n📝 ключі в сусіда')
  assert.equal(m.get(2), 'Іван, завтра (28. 12.):\n🏗 brukivka')
  const sent = [], notify = createNotifier('cron', async (_m, b) => sent.push(b), { pending: async () => [], markNotified: async () => {}, linkedChats: async () => [], digest: async () => [], crewEvening: async () => rows })
  const r = await notify(new Request('https://x/notify', { method: 'POST', headers: { 'x-cron-secret': 'cron' }, body: JSON.stringify({ mode: 'crew' }) }))
  assert.deepEqual(await r.json(), { mode: 'crew', sent: 2, failed: 0 })
})

test('migration: only the bot links chats, phone must match, functions are service-role only, Saturday counts', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261226120000_crew_telegram.sql', import.meta.url), 'utf8')
  assert.match(sql, /Telegram chat can only be linked by the bot/)
  assert.match(sql, /public\.phone_key\(p_phone\) is distinct from public\.phone_key\(c\.phone\)/)
  assert.match(sql, /grant execute on function public\.crew_claim_invite\(text, bigint\), public\.crew_confirm_contact\(bigint, text\), public\.crew_unlink_chat\(bigint\), public\.crew_evening\(\) to service_role;/)
  assert.match(sql, /alter table public\.crew_invites enable row level security/)
  assert.match(sql, /extract\(isodow from v_today\) > 6/); assert.doesNotMatch(sql, /isodow from v_today\) > 5/)
})
