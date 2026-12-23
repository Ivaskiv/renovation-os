import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { copyWeek, plannable, scheduleSignals, weekDays, isWorkday } from '../src/features/crew/schedule.ts'

const sql = readFileSync(new URL('../supabase/migrations/20261212210000_crew_schedule.sql', import.meta.url), 'utf8')
const days = weekDays(new Date(2026, 11, 14)) // Mon 14. 12. 2026
const members = [{ id: 'm1', name: 'Petr', trade: null, phone: null, active: true }, { id: 'm2', name: 'Oleh', trade: null, phone: null, active: true }, { id: 'm3', name: 'Ivan', trade: null, phone: null, active: false }]
const projects = [
  { id: 'flat', name: 'Byt 3+kk', estimate_status: 'approved', work_status: 'in_progress', requested_start_date: null, requested_end_date: '2026-12-16' },
  { id: 'house', name: 'Dům', estimate_status: 'approved', work_status: 'not_started', requested_start_date: null, requested_end_date: null },
  { id: 'draft', name: 'Kuchyně', estimate_status: 'sent', work_status: 'not_started', requested_start_date: null, requested_end_date: null },
  { id: 'done', name: 'Fasáda', estimate_status: 'approved', work_status: 'finished', requested_start_date: null, requested_end_date: null },
]

test('one person per day, owner-only RLS, tenant checked for the object', () => {
  assert.match(sql, /unique \(member_id, work_date\)/)
  assert.match(sql, /foreign key \(tenant_id, member_id\) references public\.crew_members \(tenant_id, id\)/)
  assert.match(sql, /crew_assignment_same_tenant/)
  assert.equal((sql.match(/m\.role = 'OWNER'/g) ?? []).length, 4)
  assert.doesNotMatch(sql, /to anon/)
})

test('week days and plannable objects', () => {
  assert.deepEqual([days[0], days[6]], ['2026-12-14', '2026-12-20'])
  assert.equal(isWorkday(days[5]), true); assert.equal(isWorkday(days[6]), false)
  assert.deepEqual(plannable(projects).map(p => p.id), ['flat', 'house'])
})

test('signals: object in progress without people, people on wrong objects, idle people; past and Sunday ignored', () => {
  const a = [{ id: 'a1', member_id: 'm1', project_id: 'flat', work_date: '2026-12-14', note: null }, { id: 'a2', member_id: 'm2', project_id: 'draft', work_date: '2026-12-15', note: null }, { id: 'a3', member_id: 'm1', project_id: 'done', work_date: '2026-12-15', note: null }]
  const s = scheduleSignals(days, '2026-12-14', members, projects, a)
  const kinds = s.map(x => x.date + ':' + x.kind)
  assert.ok(!kinds.includes('2026-12-14:no_crew'))
  assert.ok(kinds.includes('2026-12-15:no_crew'))
  assert.ok(kinds.includes('2026-12-15:not_approved'))
  assert.ok(kinds.includes('2026-12-15:finished'))
  assert.ok(!kinds.includes('2026-12-17:no_crew'), 'after the planned end no gap is reported')
  assert.ok(!kinds.some(k => k.startsWith('2026-12-20')), 'Sunday is off; Saturday is a working day')
  assert.ok(s.find(x => x.kind === 'idle' && x.date === '2026-12-14').text.includes('Oleh'))
  assert.ok(!s.some(x => x.kind === 'idle' && x.text.includes('Ivan')))
  assert.equal(scheduleSignals(days, '2026-12-21', members, projects, a).length, 0)
})

test('copy week skips filled cells and objects that can no longer take people', () => {
  const prev = weekDays(new Date(2026, 11, 7))
  const previous = [{ id: 'p1', member_id: 'm1', project_id: 'flat', work_date: prev[0], note: null }, { id: 'p2', member_id: 'm2', project_id: 'done', work_date: prev[0], note: null }, { id: 'p3', member_id: 'm1', project_id: 'flat', work_date: prev[1], note: null }]
  const current = [{ id: 'c1', member_id: 'm1', project_id: 'house', work_date: days[1], note: null }]
  assert.deepEqual(copyWeek(previous, prev, days, current, new Set(['flat', 'house'])), [{ member_id: 'm1', project_id: 'flat', work_date: days[0] }])
})
