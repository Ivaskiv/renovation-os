import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
const m = await server.ssrLoadModule('/src/domain/messaging.ts')
const ui = await server.ssrLoadModule('/src/features/crew/CrewContact.tsx')
await server.close()

test('phones become international digits for wa.me; junk is refused', () => {
  assert.equal(m.phoneDigits('777 123 456'), '420777123456')
  assert.equal(m.phoneDigits('+420 777 123 456'), '420777123456')
  assert.equal(m.phoneDigits('00420777123456'), '420777123456')
  assert.equal(m.phoneDigits('+380 67 123 4567'), '380671234567')
  for (const bad of ['', null, '123', 'abc']) assert.equal(m.phoneDigits(bad), null)
  assert.equal(m.whatsappUrl('777123456', 'Ахой & ok'), 'https://wa.me/420777123456?text=%D0%90%D1%85%D0%BE%D0%B9%20%26%20ok')
  assert.equal(m.whatsappUrl('', 'x'), null)
})

test('invite link only for a valid bot name and code', () => {
  assert.equal(m.telegramInviteUrl('virasro_bot', 'a'.repeat(32)), 'https://t.me/virasro_bot?start=inv_' + 'a'.repeat(32))
  assert.equal(m.telegramInviteUrl('', 'a'.repeat(32)), null)
  assert.equal(m.telegramInviteUrl('virasro_bot', 'short'), null)
})

test('day plan text matches the bot wording; both languages; empty plan is honest', () => {
  const plan = { date: '2026-12-28', projectName: 'Fasáda Čakovice', address: 'Čakovice 12', note: 'ключі в сусіда' }
  assert.equal(m.dayPlanMessage('Oleh Koval', plan, true, '2026-12-28'), 'Oleh, завтра (28. 12.):\n🏗 Fasáda Čakovice\n📍 Čakovice 12\n📝 ключі в сусіда')
  assert.match(m.dayPlanMessage('Oleh Koval', plan, false, '2026-12-28'), /^Oleh, zítra \(28\. 12\.\):/)
  assert.match(m.dayPlanMessage('Oleh', null, true, '2026-12-28'), /на 28\. 12\. вас поки не призначено/)
  assert.equal(m.tomorrowIso('2026-12-31'), '2027-01-01')
  assert.match(m.inviteMessage('Oleh Koval', 'VIRASRO', 'https://t.me/x', true), /Oleh, це VIRASRO[\s\S]*Поділитися номером[\s\S]*https:\/\/t\.me\/x$/)
})

test('contact actions: no phone → hint; linked → badge; otherwise invite + WhatsApp plan link', () => {
  const base = { id: 'm', name: 'Oleh Koval', trade: null, active: true }
  const render = member => renderToStaticMarkup(createElement(ui.CrewContact, { client: {}, member, company: 'VIRASRO', plan: null, tomorrow: '2026-12-28', busy: false }))
  assert.match(render({ ...base, phone: null }), /Додайте телефон у профілі/)
  const linked = render({ ...base, phone: '777123456', telegram_linked_at: '2026-12-26T10:00:00Z' })
  assert.match(linked, /Telegram ✓/); assert.doesNotMatch(linked, /Запросити в Telegram/)
  const fresh = render({ ...base, phone: '777123456' })
  assert.match(fresh, /Запросити в Telegram/); assert.match(fresh, /href="https:\/\/wa\.me\/420777123456\?text=/); assert.match(fresh, /rel="noopener noreferrer"/)
  assert.equal(render({ ...base, phone: '777123456', active: false }), '')
})
