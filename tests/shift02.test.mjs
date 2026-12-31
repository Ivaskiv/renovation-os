import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { askEndShift, handleNext, matchShifts, packId, parseEndShift } from '../supabase/functions/telegram-bot/workerNext.ts'

/* SHIFT-02: planned end closes the shift by itself; the owner ends a worker's shift by voice/text or in the app. */
const M = '1dfd1877-4f6e-48c4-b20e-a7a2ecdd921f'
const shifts = [{ member: M, name: 'Роман Іваськів', project: 'brukivka', started: '2026-12-31T06:00:00Z' }, { member: '2bf56e3a-ddeb-4266-9425-75d02c68933b', name: 'Dima', project: 'beton', started: '2026-12-31T06:10:00Z' }]
const calls = []
const deps = { objects: async () => ({}), assign: async () => ({}), invite: async () => ({}), botLink: async () => null,
  openShifts: async () => ({ status: 'ok', shifts }), endShift: async (c, m, e) => { calls.push([m, e]); return { status: 'ended', name: 'Роман Іваськів', hours: 6, result: 'saved' } } }

test('parse: name in any case, time optional', () => {
  assert.deepEqual(parseEndShift('Заверши зміну Роману о 13:00'), { who: 'Роману', end: '13:00' })
  assert.deepEqual(parseEndShift('закрий зміну Dima'), { who: 'Dima', end: 'now' })
  assert.deepEqual(parseEndShift('заверши зміну о 9.30'), { who: '', end: '09:30' })
  assert.equal(parseEndShift('заверши зміну о 25:00'), null)
  assert.equal(parseEndShift('Додай працівника Роман'), null)
})
test('match by word stem («Роману» → Роман Іваськів); no name → everyone on shift', () => {
  assert.deepEqual(matchShifts('Роману', shifts).map(s => s.name), ['Роман Іваськів'])
  assert.equal(matchShifts('', shifts).length, 2)
})
test('ask → confirm button → end at 13:00', async () => {
  const ask = await askEndShift(deps, 1, { who: 'Роману', end: '13:00' })
  assert.match(ask[0].text, /Завершити зміну о 13:00/)
  const data = ask[0].extra.reply_markup.inline_keyboard[0][0].callback_data
  assert.equal(data, 'w:e:' + packId(M) + ':1300'); assert.ok(data.length <= 64)
  const done = await handleNext(deps, 1, data)
  assert.deepEqual(calls.at(-1), [M, '13:00']); assert.match(done[0].text, /6 год у табель/)
  assert.equal((await handleNext(deps, 1, 'w:e:x'))[0].text, 'Скасовано.')
})
test('migration: planned times, close at the planned end every 15 min, owner end checked', () => {
  const sql = readFileSync('supabase/migrations/20261231230000_shift_plan_close.sql', 'utf8')
  assert.match(sql, /planned_end time not null default '15:30'/)
  assert.match(sql, /now\(\) > r\.plan_end \+ interval '15 minutes'/)
  assert.match(sql, /crew_shift_close_at\(r\.id, r\.plan_end, 'auto'\)/)
  assert.match(sql, /p_end <= s\.started_at or p_end > pg_catalog\.now\(\)/)
  assert.match(sql, /m\.role = 'OWNER'/)
  assert.match(sql, /cron\.schedule\('close-planned-shifts', '\*\/15 \* \* \* \*'/)
})
test('app: «Зараз на зміні» in the crew screen', () => {
  assert.match(readFileSync('src/features/crew/CrewWorkspace.tsx', 'utf8'), /<OnShiftNow client=\{client\} language=\{language\}/)
  assert.match(readFileSync('src/features/crew/OnShiftNow.tsx', 'utf8'), /owner_end_shift/)
})
