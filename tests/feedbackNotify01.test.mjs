import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

/* WORKER-14: «графік на 14 днів» really lists 14 days. FEEDBACK-NOTIFY: new feedback → Telegram to admins + badge. */
const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const p = await server.ssrLoadModule('/src/domain/portal.ts')
test.after(() => server.close())

test('worker sees 14 days: planned, free weekdays and weekends', () => {
  const days = p.workerFortnight([{ date: '2026-12-31', project: 'brukivka', address: null, note: null }], '2026-12-31')
  assert.equal(days.length, 14)
  assert.equal(days[0].work[0].project, 'brukivka')
  assert.equal(days[1].date, '2027-01-01'); assert.equal(days[1].work.length, 0); assert.equal(days[1].weekend, false)
  assert.equal(days[2].weekend, true) /* Saturday 2.1. */
  assert.equal(days[13].date, '2027-01-13')
})
test('migration: trigger queues a Telegram message per admin chat; badge count is 0 for non-admins', () => {
  const sql = readFileSync('supabase/migrations/20261231200000_feedback_notify.sql', 'utf8')
  assert.match(sql, /after insert on public\.app_feedback/)
  assert.match(sql, /telegram_admin_chats\(\)/)
  assert.match(sql, /insert into public\.telegram_outbox/)
  assert.match(sql, /when public\.is_platform_admin\(\) then .* else 0 end/s)
})
test('owner app: badge on the profile button and a menu item that opens the feedback list', () => {
  const d = readFileSync('src/app/Dashboard.tsx', 'utf8')
  assert.match(d, /useFeedbackCount\(client/)
  assert.match(d, /notify-badge/)
  assert.match(d, /openFeedbackAdmin\(\)/)
  assert.match(readFileSync('src/features/developer/FeedbackAdmin.tsx', 'utf8'), /FEEDBACK_CHANGED/)
})
