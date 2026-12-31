import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { eveningMessage, previewTargets, tomorrowOf } from '../src/domain/rolePreview.ts'
import { formatEvening } from '../supabase/functions/telegram-bot/core.ts'

test('worker preview shows exactly the evening Telegram message the bot sends', () => {
  const site = { project: 'ДЕМО · Квартира Прага 9', address: 'Praha 9, Lovosická 12', note: 'ключ у сусіда' }
  const mine = eveningMessage('Ігор', '2026-12-31', [site])
  const bot = formatEvening([{ chat_id: 1, member_name: 'Ігор', work_date: '2026-12-31', project_name: site.project, project_address: site.address, note: site.note }]).get(1)
  assert.equal(mine, bot)
  assert.equal(eveningMessage('Ігор', '2026-12-31', []), null)
  assert.equal(tomorrowOf('2026-12-31'), '2027-01-01')
})
test('DEMO shows DEMO people only; real work shows real people only', () => {
  const all = [{ id: '1', name: 'ДЕМО · Олег', demo: true }, { id: '2', name: 'Petr', demo: false }]
  assert.deepEqual(previewTargets(all, true).map(x => x.id), ['1'])
  assert.deepEqual(previewTargets(all, false).map(x => x.id), ['2'])
})
test('owner opens any role from one account; preview is look-only in the database', () => {
  const dash = readFileSync('src/app/Dashboard.tsx', 'utf8')
  assert.match(dash, /Подивитися очима…/)
  assert.match(dash, /<RolePreview /)
  assert.match(readFileSync('src/features/roles/RolePreview.tsx', 'utf8'), /owner_portal_preview/)
  const sql = readFileSync('supabase/migrations/20261230200000_role_preview.sql', 'utf8')
  assert.equal((sql.match(/if l\.preview then return/g) ?? []).length, 3)
  assert.match(sql, /m\.role = 'OWNER'/)
  assert.match(sql, /interval '1 hour'/)
})
test('DEMO tour has a step with «look as a worker»', async () => {
  const src = readFileSync('src/domain/platformTour.ts', 'utf8')
  assert.match(src, /id: 'worker-view'.*preview: 'worker'/)
})

test('TOUR-PREVIEW: the platform tour hides while «Подивитися очима…» is open, so two guides never overlap', () => {
  const d = readFileSync('src/app/Dashboard.tsx', 'utf8')
  assert.match(d, /tourStep !== null && !preview && <PlatformTour/)
})
