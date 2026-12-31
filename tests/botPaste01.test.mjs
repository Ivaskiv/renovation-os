import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWebhookHandler, startFromPaste, WORKER_HINT } from '../supabase/functions/telegram-bot/core.ts'

/* BOT-PASTE: a worker pastes the invite link as text instead of tapping it → it still works.
   BOT-FALLBACK: unknown text gets a hint for who is writing (owner commands never go to a worker or a stranger). */
const settings = { secret: 's', miniAppUrl: '' }
const req = body => new Request('https://localhost/webhook', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 's' }, body: JSON.stringify(body) })
const text = (id, t) => ({ update_id: id, message: { text: t, chat: { id: 77, type: 'private' }, from: { id: 77, first_name: 'V3' } } })
const CODE = '33b409c8c80c1b9c2151651ab07febc021a2'
const store = who => ({ consumeLink: async () => null, unlink: async () => 0, digest: async () => [], whoami: async () => who,
  claimInvite: async c => c === CODE ? { name: 'Роман', company: 'VIRASRO' } : null, confirmContact: async () => ({ status: 'mismatch' }), unlinkCrew: async () => 0,
  shift: async () => ({ status: 'no_open' }) })

test('pasted link, link without https and a bare code all become /start inv_…', () => {
  assert.equal(startFromPaste('https://t.me/RenovationOS_DevBot?start=inv_' + CODE), '/start inv_' + CODE)
  assert.equal(startFromPaste('t.me/RenovationOS_DevBot?start=inv_' + CODE + ' '), '/start inv_' + CODE)
  assert.equal(startFromPaste('inv_' + CODE), '/start inv_' + CODE)
  assert.equal(startFromPaste('привіт https://t.me/x?start=inv_' + CODE), 'привіт https://t.me/x?start=inv_' + CODE, 'only a message that is just the link')
})
test('pasting the invite link claims the invite', async () => {
  const calls = [], h = createWebhookHandler(settings, async (m, b) => calls.push({ m, b }), store(null))
  await h(req(text(1, 'https://t.me/RenovationOS_DevBot?start=inv_' + CODE)))
  assert.match(calls[0].b.text, /Вітаю, Роман! Це бот компанії VIRASRO/)
})
test('unknown text: stranger gets «хто ви?», worker gets the worker hint, owner the owner commands', async () => {
  let calls = [], h = createWebhookHandler(settings, async (m, b) => calls.push({ m, b }), store(null))
  await h(req(text(2, 'щось незрозуміле')))
  assert.doesNotMatch(calls.at(-1).b.text, /Додай працівника/); assert.match(calls.at(-1).b.text, /Хто ви/)
  calls = []; h = createWebhookHandler(settings, async (m, b) => calls.push({ m, b }), store({ role: 'worker', name: 'Роман', company: 'VIRASRO', today: '2026-12-31', next: null }))
  await h(req(text(3, 'щось незрозуміле')))
  assert.equal(calls.at(-1).b.text, WORKER_HINT.ua); assert.ok(calls.at(-1).b.reply_markup.keyboard)
  calls = []; h = createWebhookHandler(settings, async (m, b) => calls.push({ m, b }), store({ role: 'owner', company: 'VIRASRO', active: 1 }))
  await h(req(text(4, 'щось незрозуміле')))
  assert.match(calls.at(-1).b.text, /Команди: «Сьогодні»/)
})
