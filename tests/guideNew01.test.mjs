import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GUIDE, guideCurrent, guideDone, readGuide } from '../src/domain/newObjectGuide.ts'

const F = { projectId: null, workRows: 0, approved: false, activeWorkers: 0, assigned: 0, linkedAssigned: 0, shifts: 0 }
test('guide: 7 steps A→Я, each in UA and CZ', () => {
  assert.deepEqual(GUIDE.map(g => g.id), ['object', 'estimate', 'approve', 'crew', 'schedule', 'invite', 'shift'])
  for (const g of GUIDE) assert.ok(g.say[0] && g.say[1] && g.say[0] !== g.say[1])
})
test('guide: steps tick from real data, existing workers count', () => {
  assert.equal(guideCurrent(F), 0)
  assert.equal(guideCurrent({ ...F, projectId: 'p', workRows: 3 }), 2)
  assert.equal(guideCurrent({ ...F, projectId: 'p', workRows: 3, approved: true, activeWorkers: 2 }), 4)
  assert.equal(guideCurrent({ ...F, projectId: 'p', workRows: 1, approved: true, activeWorkers: 1, assigned: 1, linkedAssigned: 1, shifts: 1 }), -1)
  assert.equal(guideDone({ ...F, activeWorkers: 1 })[3], true)
})
test('guide: state survives reload, junk ignored', () => {
  assert.deepEqual(readGuide('{"startedAt":"2026-12-31T10:00:00Z","projectId":null}'), { startedAt: '2026-12-31T10:00:00Z', projectId: null })
  assert.equal(readGuide('x'), null)
})
test('guide: wired in the owner menu, hidden in DEMO and during the tour', () => {
  const d = readFileSync('src/app/Dashboard.tsx', 'utf8')
  assert.match(d, /Нова stavba від А до Я/)
  assert.match(d, /guide && !demoMode && tourStep === null && !preview && <NewObjectGuide/)
  const c = readFileSync('src/features/tour/NewObjectGuide.tsx', 'utf8')
  assert.match(c, /eq\('is_demo', false\)/)
})
test('guide UX: starts folded on phones, chip clear of the assistant; Пн–Сб skips past days; crew refreshes', () => {
  const c = readFileSync('src/features/tour/NewObjectGuide.tsx', 'utf8')
  assert.match(c, /useState\(\(\) => typeof window !== 'undefined' && window.innerWidth < NARROW_TOUR\)/)
  assert.match(readFileSync('src/features/tour/tour.css', 'utf8'), /\.guide-new \.tr-chip\{right:auto;left:12px/)
  const s = readFileSync('src/features/crew/CrewSchedule.tsx', 'utf8')
  assert.match(s, /days\.filter\(d => d >= today && isWorkday\(d\)/)
  assert.match(s, /addEventListener\('visibilitychange', back\)/)
})
test('guide: a deleted object resets the wizard to step 1', () => {
  assert.match(readFileSync('src/features/tour/NewObjectGuide.tsx', 'utf8'), /if \(!proj\.length\) \{ onState\(\{ \.\.\.state, projectId: null \}\)/)
})
