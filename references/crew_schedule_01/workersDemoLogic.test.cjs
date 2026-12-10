const test = require('node:test')
const assert = require('node:assert/strict')
const { demoWorkers, demoShifts, demoPayments } = require('./.verification/workersDemoData.js')
const { approvePending, summarize, paymentPeriodTotals, periodIncludes, validateNewWorker } = require('./.verification/workersDemoLogic.js')

test('five Excel workers and historical rates are preserved', () => {
  assert.deepEqual(demoWorkers.map(w => w.firstName), ['DIMA', 'MIŠA', 'SLAVKO', 'NAZAR', 'VOLODIA'])
  assert.deepEqual(demoWorkers.map(w => w.rateCZK), [200, 300, 220, 200, 350])
})
test('owner message 5×11 is reported, not GPS or approved payroll', () => {
  const result = summarize(demoWorkers, demoShifts, demoPayments, 'day')
  assert.equal(result.reportedHours, 55)
  assert.equal(result.approvedHours, 0)
  assert.equal(result.approvedAccrualCZK, 0)
  assert.equal(result.pendingShifts, 5)
  assert.ok(demoShifts.filter(s => s.origin === 'OWNER_DEMO').every(s => s.plannedHours === null))
})
test('one explicit demo approval produces 55 payable hours and CZK 13970', () => {
  const ids = demoShifts.filter(s => s.status === 'PENDING').map(s => s.id)
  const approved = approvePending(demoShifts, ids)
  const result = summarize(demoWorkers, approved, demoPayments, 'day')
  assert.equal(result.approvedHours, 55)
  assert.equal(result.approvedAccrualCZK, 13970)
  assert.equal(result.pendingShifts, 0)
})
test('repeat approval idempotent', () => {
  const ids = demoShifts.filter(s => s.status === 'PENDING').map(s => s.id)
  const once = approvePending(demoShifts, ids)
  const twice = approvePending(once, ids)
  assert.deepEqual(twice, once)
})
test('payments are attributed to pay period, not transfer date', () => {
  const nov = paymentPeriodTotals(demoPayments, '2026-11')
  const oct = paymentPeriodTotals(demoPayments, '2026-10')
  assert.equal(nov.advances, 1500)
  assert.equal(nov.salaries, 0)
  assert.equal(oct.salaries, 11000)
  assert.equal(oct.topUps, 2000)
})
test('calendar periods are deterministic in anchor date', () => {
  assert.equal(periodIncludes('2026-11-20', 'day'), true)
  assert.equal(periodIncludes('2026-11-23', 'week'), false)
  assert.equal(periodIncludes('2026-11-23', 'month'), true)
})
test('new worker requires specialty, name, and brigade only for brigade workers', () => {
  const base = { firstName: 'Іван', specialization: 'zednik', type: 'PERMANENT', brigadeId: '', rateCZK: '', secondarySpecializations: [] }
  assert.equal(validateNewWorker(base), null)
  assert.match(validateNewWorker({ ...base, specialization: '' }), /спеціалізацію/)
  assert.match(validateNewWorker({ ...base, firstName: '' }), /ім’я/)
  assert.match(validateNewWorker({ ...base, type: 'BRIGADE' }), /бригаду/)
  assert.match(validateNewWorker({ ...base, secondarySpecializations: ['zednik'] }), /дублюватися/)
  assert.match(validateNewWorker({ ...base, rateCZK: '-5' }), /невід’ємним/)
})

const { previewSchedule, applySchedule } = require('./.verification/workersDemoLogic.js')
const projects = ['FANDA SVITINSKYJ', 'kralupy2']
const standard = {
  projectId: 'kralupy2', workerIds: demoWorkers.map(w => w.id),
  from: '2026-11-24', to: '2026-11-27', weekdays: [1, 2, 3, 4, 5],
  startTime: '07:00', endTime: '16:00', breakMinutes: 60,
}

test('bulk schedule makes exactly 20 planned shifts (160 hours) without actual hours', () => {
  const preview = previewSchedule(demoShifts, demoWorkers, projects, standard)
  assert.equal(preview.error, null)
  assert.deepEqual(preview.conflicts, [])
  assert.equal(preview.newRows.length, 20)
  assert.equal(preview.totalHours, 160)
  assert.ok(preview.newRows.every(row => row.status === 'PLANNED' && row.actualHours === null && row.plannedHours === 8))
  const saved = applySchedule(demoShifts, preview)
  assert.equal(summarize(demoWorkers, saved, [], 'month').reportedHours, 55)
  assert.equal(summarize(demoWorkers, saved, [], 'month').approvedAccrualCZK, 0)
})

test('repeating schedule is idempotent, no double shifts', () => {
  const once = applySchedule(demoShifts, previewSchedule(demoShifts, demoWorkers, projects, standard))
  const repeatPreview = previewSchedule(once, demoWorkers, projects, standard)
  assert.equal(repeatPreview.newRows.length, 0)
  assert.equal(repeatPreview.skipped, 20)
  assert.deepEqual(applySchedule(once, repeatPreview), once)
})

test('planned shift on reported workday links to existing record, without approving or altering facts', () => {
  const input = { ...standard, from: '2026-11-20', to: '2026-11-20', weekdays: [5], startTime: '07:00', endTime: '18:00', breakMinutes: 0 }
  const preview = previewSchedule(demoShifts, demoWorkers, projects, input)
  assert.equal(preview.attachPlans.length, 5)
  assert.equal(preview.newRows.length, 0)
  const updated = applySchedule(demoShifts, preview)
  assert.equal(updated.length, demoShifts.length)
  assert.ok(updated.filter(s => s.date === '2026-11-20').every(s => s.actualHours === 11 && s.plannedHours === 11 && s.status === 'PENDING'))
})

test('cross-project conflict stops entire batch atomically', () => {
  const input = { ...standard, from: '2026-11-23', to: '2026-11-24', weekdays: [1, 2] }
  const preview = previewSchedule(demoShifts, demoWorkers, projects, input)
  assert.ok(preview.conflicts.length > 0)
  assert.deepEqual(applySchedule(demoShifts, preview), demoShifts)
})

test('different plan for same worker/date is rejected without overwriting', () => {
  const input = { ...standard, from: '2026-11-23', to: '2026-11-23', weekdays: [1], workerIds: ['xlsx-2'], startTime: '07:00', endTime: '18:00', breakMinutes: 0 }
  const preview = previewSchedule(demoShifts, demoWorkers, projects, input)
  assert.equal(preview.conflicts.length, 1)
  assert.deepEqual(applySchedule(demoShifts, preview), demoShifts)
})

test('invalid inputs do not produce plan', () => {
  for (const input of [
    { ...standard, workerIds: [] },
    { ...standard, workerIds: ['unknown'] },
    { ...standard, projectId: 'not real' },
    { ...standard, from: '2026-11-31' },
    { ...standard, from: '2026-11-28', to: '2026-11-27' },
    { ...standard, from: '2026-11-01', to: '2026-12-02' },
    { ...standard, weekdays: [] },
    { ...standard, startTime: '18:00', endTime: '07:00' },
    { ...standard, breakMinutes: 600 },
  ]) {
    const preview = previewSchedule(demoShifts, demoWorkers, projects, input)
    assert.ok(preview.error, JSON.stringify(input))
    assert.equal(preview.newRows.length, 0)
    assert.deepEqual(applySchedule(demoShifts, preview), demoShifts)
  }
})
