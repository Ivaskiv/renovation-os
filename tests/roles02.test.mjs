import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { welcome } from '../supabase/functions/telegram-bot/welcome.ts'
import { KIND_KEYBOARD, NO_PROJECTS } from '../supabase/functions/telegram-bot/files.ts'
import { shiftReplies } from '../supabase/functions/telegram-bot/shifts.ts'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const { workerChat, workerWelcome, KIND_BUTTONS, WORKER_BUTTONS, NO_PROJECTS_WORKER, shiftStarted, shiftEnded } = await vite.ssrLoadModule('/src/domain/botPreview.ts')
await vite.close()
const today = '2026-12-30'
const site = { date: '2026-12-31', project: 'ДЕМО · Квартира Прага 9', address: 'Praha 9', note: null }

test('the worker greeting in the preview is the bot greeting, word for word', () => {
  for (const next of [site, null]) {
    const bot = welcome('ua', { role: 'worker', name: 'Ігор', company: 'VIRASRO', today, next: next && { date: next.date, project: next.project, address: next.address } }, 'Ігор', new Date('2026-12-30T10:00:00Z'))
    assert.equal(workerWelcome('Ігор', 'VIRASRO', today, next), bot.text)
    assert.deepEqual(WORKER_BUTTONS, bot.buttons.map(r => r.map(b => b.text)))
  }
})
test('photo buttons and the «no object» answer are the bot ones', () => {
  assert.deepEqual(KIND_BUTTONS, KIND_KEYBOARD.inline_keyboard.map(r => r.map(b => b.text)))
  assert.equal(NO_PROJECTS_WORKER, NO_PROJECTS.worker)
})
test('chat: /start → greeting → 18:00 tomorrow → photo → saved to the object', () => {
  const chat = workerChat('Ігор', 'VIRASRO', today, [site])
  assert.equal(chat[0].text, '/start')
  assert.equal(chat[2].at, '18:00'); assert.match(chat[2].text, /Ігор, завтра \(31\. 12\.\)/)
  assert.ok(chat.some(m => m.text === '📷 Фото збережено: «ДЕМО · Квартира Прага 9».'))
  assert.equal(chat.at(-1).text, shiftEnded(site.project))
  assert.equal(workerChat('Ігор', 'VIRASRO', today, []).at(-1).text, NO_PROJECTS.worker)
  assert.ok(!workerChat('Ігор', 'VIRASRO', today, []).some(m => m.text.includes('Зміну')))
  const two = workerChat('Ігор', 'VIRASRO', today, [site, { ...site, date: '2027-01-02', project: 'Kladno' }])
  assert.ok(two.some(m => m.text === 'Фото з якого об\'єкта?'))
})
test('the preview has a «Telegram-бот» tab for workers', () => {
  const src = readFileSync('src/features/roles/RolePreview.tsx', 'utf8')
  assert.match(src, /Telegram-бот/); assert.match(src, /<BotChat /)
})
test('shift texts in the preview are the bot ones', () => {
  const p = 'ДЕМО · Квартира Прага 9'
  assert.equal(shiftReplies('ua', { status: 'started', project: p, started: '2026-12-30T06:00:00Z' })[0].text, shiftStarted(p))
  assert.equal(shiftReplies('ua', { status: 'ended', project: p, started: '2026-12-30T06:00:00Z', ended: '2026-12-30T14:30:00Z', hours: 8.5, result: 'saved' })[0].text, shiftEnded(p))
})
