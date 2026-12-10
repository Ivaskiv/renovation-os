import test from 'node:test'
import assert from 'node:assert/strict'
import { previewSchedule, applySchedule, summarize, periodIncludes } from '../src/features/crew/workersDemoLogic.ts'
import { demoWorkers, demoShifts, demoProjects } from '../src/features/crew/workersDemoData.ts'

const input = { projectId: 'kralupy2', workerIds: demoWorkers.map(w => w.id), from: '2026-11-24', to: '2026-11-27', weekdays: [2, 3, 4, 5], startTime: '07:00', endTime: '16:00', breakMinutes: 60 }
test('batch planning preserves facts and is idempotent', () => {
  const preview = previewSchedule(demoShifts, demoWorkers, demoProjects, input)
  assert.equal(preview.newRows.length, 20); assert.equal(preview.totalHours, 160)
  assert.ok(preview.newRows.every(s => s.actualHours === null))
  const rows = applySchedule(demoShifts, preview)
  assert.deepEqual(rows.filter(s => s.origin === 'OWNER_DEMO'), demoShifts.filter(s => s.origin === 'OWNER_DEMO'))
  assert.equal(summarize(demoWorkers, rows, [], 'month').approvedHours, 0)
  const repeat = previewSchedule(rows, demoWorkers, demoProjects, input)
  assert.equal(repeat.skipped, 20); assert.deepEqual(applySchedule(rows, repeat), rows)
  for (const period of ['day', 'week', 'month']) assert.ok(rows.some(s => s.date === '2026-11-24' && periodIncludes(s.date, period, '2026-11-24')))
})
test('linking pending facts and conflicts preserve the whole batch', () => {
  const link = { ...input, from: '2026-11-20', to: '2026-11-20', weekdays: [5] }
  const preview = previewSchedule(demoShifts, demoWorkers, demoProjects, link)
  assert.equal(preview.attachPlans.length, 5)
  const rows = applySchedule(demoShifts, preview)
  assert.ok(rows.filter(s => s.origin === 'OWNER_DEMO').every(s => s.actualHours === 11 && s.status === 'PENDING' && s.plannedHours === 8))
  for (const request of [{ ...input, from: '2026-11-23', weekdays: [1, 2] }, { ...link, startTime: '08:00' }]) {
    const existing = request.from === '2026-11-23' ? demoShifts : rows
    const conflict = previewSchedule(existing, demoWorkers, demoProjects, request)
    assert.ok(conflict.conflicts.length); assert.deepEqual(applySchedule(existing, conflict), existing)
  }
})
test('invalid schedule fields are rejected', () => {
  for (const patch of [{ from: '2026-02-30' }, { to: '2027-01-01' }, { workerIds: [] }, { weekdays: [] }, { endTime: '07:00' }, { breakMinutes: -1 }, { breakMinutes: 540 }, { breakMinutes: NaN }]) assert.ok(previewSchedule(demoShifts, demoWorkers, demoProjects, { ...input, ...patch }).error)
})
