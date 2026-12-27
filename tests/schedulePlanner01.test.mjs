import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const s = await server.ssrLoadModule('/src/domain/schedulePlanner.ts')
test.after(() => server.close())

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'm' + i, name: 'M' + i, speed: 1, active: true }))
const base = { from: '2027-01-04', saturdays: false, maxPerSite: 4 } /* Monday */

test('one site, exactly enough people: finishes on the deadline, nobody idle', () => {
  const plan = s.planSchedule([{ id: 'a', name: 'A', start: null, deadline: '2027-01-08', needDays: 10 }], people(2), base)
  assert.equal(plan.allOnTime, true)
  assert.equal(plan.outcomes[0].finish, '2027-01-08')
  assert.equal(plan.cells.length, 10)
  assert.equal(plan.idleDays, 0)
  assert.deepEqual(s.planAdvice([{ id: 'a', name: 'A', start: null, deadline: '2027-01-08', needDays: 10 }], people(2), base), [])
})

test('parallel sites: earliest deadline gets its pace, the rest work the later site, both on time', () => {
  const P = [{ id: 'b', name: 'B', start: null, deadline: '2027-01-22', needDays: 10 }, { id: 'a', name: 'A', start: null, deadline: '2027-01-08', needDays: 5 }]
  const plan = s.planSchedule(P, people(2), base)
  assert.equal(plan.allOnTime, true)
  assert.equal(plan.outcomes.find(x => x.id === 'a').finish, '2027-01-08')
  assert.ok(plan.outcomes.find(x => x.id === 'b').finish <= '2027-01-22')
  assert.ok(plan.idleDays <= 1) /* only the last half-day of B, when one person is enough */
  for (const day of new Set(plan.cells.map(c => c.work_date))) assert.ok(plan.cells.filter(c => c.work_date === day).length <= 2)
})

test('sequential sites: a site with a later start date waits for it', () => {
  const plan = s.planSchedule([{ id: 'a', name: 'A', start: '2027-01-11', deadline: '2027-01-15', needDays: 4 }], people(1), base)
  assert.ok(plan.cells.every(c => c.work_date >= '2027-01-11'))
  assert.equal(plan.outcomes[0].finish, '2027-01-14')
})

test('late: advice says how many people to add and the realistic date', () => {
  const P = [{ id: 'a', name: 'A', start: null, deadline: '2027-01-08', needDays: 20 }]
  const plan = s.planSchedule(P, people(2), base)
  assert.equal(plan.allOnTime, false)
  assert.equal(plan.outcomes[0].finish, '2027-01-15')
  assert.equal(plan.outcomes[0].lateDays, 5)
  const advice = s.planAdvice(P, people(2), base)
  assert.deepEqual(advice.find(a => a.kind === 'people'), { kind: 'people', count: 2 })
  assert.deepEqual(advice.at(-1), { kind: 'deadline', projectId: 'a', name: 'A', date: '2027-01-15' })
  assert.equal(advice.some(a => a.kind === 'saturdays'), false)
  assert.match(s.adviceText(advice.find(a => a.kind === 'people'), true, x => x), /Додайте 2 людини/)
})

test('Saturdays are the first suggestion when they are enough', () => {
  const P = [{ id: 'a', name: 'A', start: null, deadline: '2027-01-09', needDays: 12 }]
  const advice = s.planAdvice(P, people(2), base)
  assert.equal(advice[0].kind, 'saturdays')
  assert.equal(s.planSchedule(P, people(2), { ...base, saturdays: true }).allOnTime, true)
})

test('people limit per site and the start date are suggested when they are what blocks', () => {
  const crowded = [{ id: 'a', name: 'A', start: null, deadline: '2027-01-08', needDays: 25 }]
  assert.ok(s.planAdvice(crowded, people(6), { ...base, maxPerSite: 3 }).some(a => a.kind === 'perSite' && a.count === 6))
  const waiting = [{ id: 'a', name: 'A', start: '2027-01-07', deadline: '2027-01-08', needDays: 6 }]
  assert.ok(s.planAdvice(waiting, people(2), base).some(a => a.kind === 'startNow'))
})

test('already planned days count and keep the person busy; faster people count more', () => {
  const fixed = [{ member_id: 'm0', project_id: 'a', work_date: '2027-01-04' }]
  const plan = s.planSchedule([{ id: 'a', name: 'A', start: null, deadline: null, needDays: 3 }], [{ id: 'm0', name: 'Fast', speed: 1.5, active: true }], { ...base, fixed })
  assert.equal(plan.cells.some(c => c.work_date === '2027-01-04'), false)
  assert.equal(plan.outcomes[0].finish, '2027-01-05')
})

test('inactive people are not planned; no work means nothing to plan', () => {
  const plan = s.planSchedule([{ id: 'a', name: 'A', start: null, deadline: '2027-01-08', needDays: 2 }], [{ id: 'x', name: 'X', speed: 1, active: false }, ...people(1)], base)
  assert.ok(plan.cells.every(c => c.member_id === 'm0'))
  assert.equal(s.planSchedule([{ id: 'a', name: 'A', start: null, deadline: null, needDays: 0 }], people(2), base).cells.length, 0)
})

test('apply only the next days and only empty cells', () => {
  const plan = s.planSchedule([{ id: 'a', name: 'A', start: null, deadline: null, needDays: 30 }], people(2), base)
  const cells = s.cellsToApply(plan, '2027-01-04', 7, [{ member_id: 'm1', work_date: '2027-01-05' }])
  assert.ok(cells.every(c => c.work_date <= '2027-01-10'))
  assert.equal(cells.some(c => c.member_id === 'm1' && c.work_date === '2027-01-05'), false)
  assert.equal(cells.length, 9) /* Mon–Fri × 2 people, minus the taken cell */
})

test('work left from the estimate: labor money / (average rate × 8 h) minus done days', () => {
  const doc = { rows: { labor: [{ id: 1, description: 'Práce', quantity: '1', unit: '', rate: '48000' }], work: [{ id: 2, description: 'x', costs: { labor: '16000' } }], materials: [], transport: [], other: [] } }
  const cents = s.laborCents(doc)
  assert.equal(cents, 6400000)
  assert.equal(s.averageRate([20000, 30000, null]), 25000)
  assert.equal(s.remainingDays(cents, 25000, 10), 22)
  assert.equal(s.remainingDays(0, 25000, 0), null)
  assert.equal(s.remainingDays(cents, null, 0), null)
})
