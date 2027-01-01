import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { workerFortnight } from '../src/domain/portal.ts'

test('schedule: a subcontractor sees his deadlines on the right day', () => {
  const m = [{ title: 'Rozvody', project: 'ПІЛОТ', address: null, due: '2027-01-05', price_cents: 2100000, status: 'submitted' }, { title: 'Hotovo', project: 'ПІЛОТ', address: null, due: '2027-01-04', price_cents: 1, status: 'accepted' }]
  const days = workerFortnight([], '2027-01-04', 14, m)
  assert.equal(days[1].due.length, 1); assert.equal(days[0].due.length, 0)
})
test('schedule: portal and owner screen show milestones', () => {
  assert.match(readFileSync('supabase/migrations/20270101170000_portal_milestones.sql', 'utf8'), /'milestones', coalesce/)
  assert.match(readFileSync('src/features/portal/PortalPage.tsx', 'utf8'), /Підряд: етапи й дедлайни/)
  assert.match(readFileSync('src/features/crew/CrewWorkspace.tsx', 'utf8'), /<SubcontractDeadlines/)
})
