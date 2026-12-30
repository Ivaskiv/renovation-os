import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { welcome } from '../supabase/functions/telegram-bot/welcome.ts'
import { KIND_KEYBOARD, NO_PROJECTS } from '../supabase/functions/telegram-bot/files.ts'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const { workerChat, workerWelcome, KIND_BUTTONS, WORKER_BUTTONS, NO_PROJECTS_WORKER } = await vite.ssrLoadModule('/src/domain/botPreview.ts')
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
  assert.equal(chat.at(-1).text, '📷 Фото збережено: «ДЕМО · Квартира Прага 9».')
  assert.equal(workerChat('Ігор', 'VIRASRO', today, []).at(-1).text, NO_PROJECTS.worker)
  const two = workerChat('Ігор', 'VIRASRO', today, [site, { ...site, date: '2027-01-02', project: 'Kladno' }])
  assert.ok(two.some(m => m.text === 'Фото з якого об\'єкта?'))
})
test('the preview has a «Telegram-бот» tab for workers', () => {
  const src = readFileSync('src/features/roles/RolePreview.tsx', 'utf8')
  assert.match(src, /Telegram-бот/); assert.match(src, /<BotChat /)
})
