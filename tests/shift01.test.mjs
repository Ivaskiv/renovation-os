import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isShiftText, shiftCallback, shiftReplies, shiftKeyboard } from '../supabase/functions/telegram-bot/shifts.ts'
import { welcome } from '../supabase/functions/telegram-bot/welcome.ts'

test('buttons and words start / end a shift', () => {
  assert.equal(isShiftText('▶️ Почати зміну'), 'start'); assert.equal(isShiftText('⏹ Ukončit směnu'), 'end')
  assert.equal(isShiftText('завершити зміну'), 'end'); assert.equal(isShiftText('привіт'), null)
  assert.deepEqual(shiftCallback('s:start'), { action: 'start' })
  assert.deepEqual(shiftCallback('s:p:11111111-2222-3333-4444-555555555555'), { action: 'start', project: '11111111-2222-3333-4444-555555555555' })
  assert.equal(shiftCallback('s:p:bad'), null)
  assert.equal(shiftKeyboard('ua').is_persistent, true)
})
test('every database answer becomes a clear message', () => {
  const r = (a, lang = 'ua') => shiftReplies(lang, a).map(x => x.text).join('\n')
  assert.match(r({ status: 'ended', project: 'X', started: '2026-12-30T06:00:00Z', ended: '2026-12-30T14:30:00Z', hours: 8.5, result: 'owner_set' }), /Власник уже вписав/)
  assert.match(r({ status: 'ended', project: 'X', started: '2026-12-30T06:00:00Z', ended: '2026-12-30T14:30:00Z', hours: 8.5, result: 'locked' }), /закрито/)
  assert.match(r({ status: 'already', project: 'X', started: '2026-12-30T06:00:00Z' }), /вже йде з 07:00/)
  assert.match(r({ status: 'no_open', auto: { date: '2026-12-29', project: 'X', hours: 8, result: 'saved' } }), /закрила сама: 8 год/)
  assert.match(r({ status: 'no_projects' }), /не поставили/)
  const choose = shiftReplies('ua', { status: 'choose', choices: [{ id: '11111111-2222-3333-4444-555555555555', name: 'A' }, { id: '21111111-2222-3333-4444-555555555555', name: 'B' }] })[0]
  assert.equal(choose.extra.reply_markup.inline_keyboard.length, 2)
  assert.match(r({ status: 'started', project: 'X', started: '2026-12-30T06:00:00Z' }, 'cz'), /Směna začala v 07:00/)
})
test('the worker greeting has the shift buttons; the bot routes them; the database keeps the rules', () => {
  const w = welcome('ua', { role: 'worker', name: 'Ігор', company: 'V', today: '2026-12-30', next: null }, 'Ігор', new Date())
  assert.deepEqual(w.buttons[0].map(b => b.data), ['s:start', 's:end'])
  const core = readFileSync('supabase/functions/telegram-bot/core.ts', 'utf8')
  assert.match(core, /cq\.data\.startsWith\('s:'\)/); assert.match(core, /isShiftText\(text\)/)
  const sql = readFileSync('supabase/migrations/20261230220000_bot_shifts.sql', 'utf8')
  assert.match(sql, /crew_shifts_one_open on public\.crew_shifts \(member_id\) where ended_at is null/)
  assert.match(sql, /w\.source in \('owner', 'import'\) then v_result := 'owner_set'/)
  assert.match(sql, /round\(v_minutes \/ 15\) \* 0\.25/)
  assert.match(sql, /grant execute on function public\.telegram_shift\(bigint, text, uuid\) to service_role/)
})

test('SHIFT-TEXT: emoji with or without U+FE0F and extra spaces still count', async () => {
  const { isShiftText } = await import('../supabase/functions/telegram-bot/shifts.ts')
  assert.equal(isShiftText('⏹️ Завершити зміну'), 'end'); assert.equal(isShiftText('⏹ Завершити  зміну '), 'end')
  assert.equal(isShiftText('▶ Почати зміну'), 'start'); assert.equal(isShiftText('▶️ Začít směnu'), 'start')
  assert.equal(isShiftText('привіт'), null)
})
