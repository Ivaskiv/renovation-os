import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { journeySteps, pickTestMember, phoneOk } from '../src/domain/testJourney.ts'

const base = { member: null, assignedToday: null, inviteMade: false, openShift: null, hoursToday: null }
const cur = f => journeySteps(f).find(s => s.current)?.id ?? 'all-done'

test('the path goes add → schedule → invite → join → start → end, from the real data', () => {
  assert.equal(cur(base), 'add')
  const m = { id: '1', name: 'Тест', phone: '+420 777 123 456', telegram: false }
  assert.equal(cur({ ...base, member: { ...m, phone: null } }), 'add', 'no phone = the bot cannot match the worker')
  assert.equal(cur({ ...base, member: m }), 'schedule')
  assert.equal(cur({ ...base, member: m, assignedToday: 'brukivka' }), 'invite')
  assert.equal(cur({ ...base, member: m, assignedToday: 'brukivka', inviteMade: true }), 'join')
  const joined = { ...m, telegram: true }
  assert.equal(cur({ ...base, member: joined, assignedToday: 'brukivka' }), 'start')
  assert.equal(cur({ ...base, member: joined, assignedToday: 'brukivka', openShift: { project: 'brukivka', started: 'x' } }), 'end')
  assert.equal(cur({ ...base, member: joined, assignedToday: 'brukivka', hoursToday: 0.25 }), 'all-done')
  assert.deepEqual(journeySteps(base).filter(s => s.where === 'phone').map(s => s.id), ['join', 'start', 'end'])
})
test('test worker: the picked one, else the newest with a phone', () => {
  const list = [{ id: 'a', phone: null, created_at: '2026-12-30' }, { id: 'b', phone: '0967780000', created_at: '2026-12-01' }, { id: 'c', phone: '777123456', created_at: '2026-12-20' }]
  assert.equal(pickTestMember(list, null).id, 'c')
  assert.equal(pickTestMember(list, 'a').id, 'a')
  assert.ok(phoneOk('096 778 07 25')); assert.ok(!phoneOk('123'))
})
test('the panel lives in the developer tab and uses the same writes as the screens', () => {
  const src = readFileSync('src/features/developer/TestJourney.tsx', 'utf8')
  for (const w of ['crew_add_member', 'create_crew_invite', "from('crew_assignments')", "from('crew_shifts')", 'telegramInviteUrl']) assert.ok(src.includes(w), w)
  assert.match(readFileSync('src/features/account/OwnerAccount.tsx', 'utf8'), /<TestJourney /)
})
