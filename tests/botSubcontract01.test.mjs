import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleScCallback, handleScText, parseExtra, scButton } from '../supabase/functions/telegram-bot/subcontractBot.ts'
import { packId } from '../supabase/functions/telegram-bot/workerNext.ts'

const SUB = '5c1014b6-c253-4750-97ee-3fb54e3ee35d', MS1 = '11111111-1111-4111-8111-111111111111', MS2 = '22222222-2222-4222-8222-222222222222'
const me = { member: 'm', name: 'Роман', subs: [{ id: SUB, title: 'Elektro', project: 'ПІЛОТ', status: 'in_progress', price: 6000000, advance: 1000000, paid: 1000000, advance_billed: true,
  milestones: [{ id: MS1, title: 'Demontáž', due: '2027-01-08', price: 1200000, status: 'accepted', billed: false }, { id: MS2, title: 'Rozvody', due: '2027-01-18', price: 2100000, status: 'planned', billed: false }] }] }
function deps(over = {}) {
  const calls = []
  let state = null
  return { calls, d: {
    me: async () => me, submit: async (c, ms) => { calls.push(['submit', ms]); return { status: 'ok', title: 'Rozvody' } },
    invoice: async (...a) => { calls.push(['invoice', ...a.slice(1)]); return { status: 'ok', amount: 1200000, due: '2027-01-20', number: a[4] } },
    extra: async (...a) => { calls.push(['extra', ...a.slice(1)]); return { status: 'ok', code: 'D1' } },
    state: async (c, kind, payload) => { state = kind ? { kind, payload } : null }, take: async () => { const s = state; state = null; return s },
    msDecide: async (c, ms, ok) => { calls.push(['decide', ms, ok]); return { status: ok ? 'accepted' : 'rejected', title: 'Rozvody' } },
    invApprove: async () => ({ status: 'blocked' }), ...over } }
}
test('sc bot: buttons in UA and CZ, extra work parsing', () => {
  assert.equal(scButton('✅ Етап готовий'), 'done'); assert.equal(scButton('🧾 Moje faktura'), 'inv'); assert.equal(scButton('привіт'), null)
  assert.deepEqual(parseExtra('Новий ввідний кабель від лічильника 8 000 Kč'), { title: 'Новий ввідний кабель від лічильника', cents: 800000 })
  assert.equal(parseExtra('8000'), null)
})
test('sc bot: not a subcontractor → null (shifts work as before); shift button → explains, no shift', async () => {
  const { d } = deps({ me: async () => null })
  assert.equal(await handleScText(d, 1, '▶️ Почати зміну', 'ua', true), null)
  const r = await handleScText(deps().d, 1, '▶️ Почати зміну', 'ua', true)
  assert.match(r[0].text, /зміни й години не потрібні/)
})
test('sc bot: etap hotový offers only open milestones; invoice only for accepted ones, number then saved', async () => {
  const { d, calls } = deps()
  const done = await handleScText(d, 1, '✅ Етап готовий', 'ua', false)
  assert.deepEqual(done[0].extra.reply_markup.inline_keyboard.map(r => r[0].callback_data), ['c:s:' + packId(MS2)])
  await handleScCallback(d, 1, 'c:s:' + packId(MS2), 'ua'); assert.deepEqual(calls.at(-1), ['submit', MS2])
  const inv = await handleScText(d, 1, '🧾 Моя фактура', 'ua', false)
  assert.deepEqual(inv[0].extra.reply_markup.inline_keyboard.map(r => r[0].callback_data), [`c:i:${packId(SUB)}:${packId(MS1)}`])
  await handleScCallback(d, 1, `c:i:${packId(SUB)}:${packId(MS1)}`, 'ua')
  const saved = await handleScText(d, 1, 'FV-2027-004', 'ua', false)
  assert.deepEqual(calls.at(-1), ['invoice', SUB, 'milestone', MS1, 'FV-2027-004']); assert.match(saved[0].text, /підготовлено.*підпишіть/)
  for (const row of inv[0].extra.reply_markup.inline_keyboard) assert.ok(Buffer.byteLength(row[0].callback_data) <= 64)
})
test('sc bot: extra work → addendum draft; owner buttons decide milestone, early invoice blocked', async () => {
  const { d, calls } = deps()
  await handleScText(d, 1, '🔧 Додаткова робота', 'ua', false)
  const r = await handleScText(d, 1, 'Новий ввідний кабель 8000', 'ua', false)
  assert.deepEqual(calls.at(-1), ['extra', SUB, 'Новий ввідний кабель', 800000]); assert.match(r[0].text, /лише після його «так»/)
  const a = await handleScCallback(d, 630111093, 'o:ma:' + MS2, 'ua'); assert.deepEqual(calls.at(-1), ['decide', MS2, true]); assert.match(a[0].text, /прийнято/)
  const b = await handleScCallback(d, 630111093, 'o:ia:' + MS2, 'ua'); assert.match(b[0].text, /ще не прийнятий/)
})
test('sc bot: wired in core before shifts and in index', () => {
  const core = readFileSync('supabase/functions/telegram-bot/core.ts', 'utf8'), idx = readFileSync('supabase/functions/telegram-bot/index.ts', 'utf8')
  assert.ok(core.indexOf('handleScText(sc') < core.indexOf("store?.shift && isShiftText(text)) {"))
  assert.match(core, /\^\(c:\[sixr\]:\|j:\[wyndveaxc\]\|o:\(ma\|mr\|ia\|ca\|cr\|sa\|vc\|da\|dr\|sh\|sn\):\)/); assert.match(idx, /files, sc\)/)
  const sql = readFileSync('supabase/migrations/20270101150000_bot_subcontract.sql', 'utf8')
  assert.match(sql, /to service_role;/); assert.doesNotMatch(sql, /to authenticated/)
})
test('sc bot: Ukrainian names of milestones in a Ukrainian chat; notifier accepts the vault key', async () => {
  const { msName } = await import('../supabase/functions/telegram-bot/subcontractBot.ts')
  assert.equal(msName('Nové rozvody (kabely) ve všech místnostech', 'ua'), 'Нові кабелі в усіх кімнатах')
  assert.equal(msName('Nové rozvody (kabely) ve všech místnostech', 'cz'), 'Nové rozvody (kabely) ve všech místnostech')
  assert.equal(msName('Vícepráce D1: Nový přívod', 'ua'), 'Додаткова робота D1: Nový přívod')
  const { createNotifier } = await import('../supabase/functions/telegram-bot/core.ts')
  const n = createNotifier('', async () => ({}), { pending: async () => [], markNotified: async () => {}, linkedChats: async () => [], digest: async () => [] }, null, async s => s === 'k'.repeat(40))
  assert.equal((await n(new Request('http://x/notify', { method: 'POST', headers: { 'x-cron-secret': 'bad' } }))).status, 401)
  assert.equal((await n(new Request('http://x/notify', { method: 'POST', headers: { 'x-cron-secret': 'k'.repeat(40) }, body: '{}' }))).status, 200)
})
