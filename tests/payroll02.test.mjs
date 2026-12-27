import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
const m = await server.ssrLoadModule('/src/domain/payrollMonth.ts')
const tr = await server.ssrLoadModule('/src/domain/travel.ts')
test.after(() => server.close())

test('month helpers: end of month, shift across years, membership', () => {
  assert.equal(m.monthEnd('2027-02-01'), '2027-02-28')
  assert.equal(m.monthEnd('2028-02-01'), '2028-02-29')
  assert.equal(m.shiftMonth('2027-01-01', -1), '2026-12-01')
  assert.equal(m.shiftMonth('2026-12-01', 1), '2027-01-01')
  assert.equal(m.inMonth('2027-01-01', '2027-01-31'), true)
  assert.equal(m.inMonth('2027-01-01', '2027-02-01'), false)
})

test('plan → worklogs: only up to today, inside the month, not already logged', () => {
  const plan = [
    { member_id: 'a', project_id: 'p', work_date: '2027-01-04' },
    { member_id: 'a', project_id: 'p', work_date: '2027-01-05' },
    { member_id: 'a', project_id: 'p', work_date: '2027-01-20' },
    { member_id: 'b', project_id: 'p', work_date: '2026-12-31' },
  ]
  const logs = [{ member_id: 'a', project_id: 'p', work_date: '2027-01-05', hours: 6, rate_cents: null }]
  const out = m.planToWorklogs('2027-01-01', '2027-01-10', plan, logs)
  assert.deepEqual(out, [{ member_id: 'a', project_id: 'p', work_date: '2027-01-04', hours: 8, rate_cents: null, source: 'plan' }])
})

test('pay lines: worklog rate wins over the current rate, inactive people without hours are hidden', () => {
  const members = [
    { id: 'a', name: 'Petr', engagement: 'dpp', tax_declaration: false, hourly_rate_cents: 30000, active: true },
    { id: 'b', name: 'Adam', engagement: 'osvc', hourly_rate_cents: 40000, active: true },
    { id: 'c', name: 'Old', engagement: 'dpp', hourly_rate_cents: 20000, active: false },
  ]
  const logs = [
    { member_id: 'a', project_id: 'p', work_date: '2027-01-04', hours: 8, rate_cents: 25000 },
    { member_id: 'a', project_id: 'q', work_date: '2027-01-05', hours: 8, rate_cents: null },
    { member_id: 'b', project_id: 'p', work_date: '2027-01-04', hours: 10, rate_cents: null },
    { member_id: 'a', project_id: 'p', work_date: '2027-02-01', hours: 8, rate_cents: null },
  ]
  const lines = m.payLines('2027-01-01', members, logs)
  assert.deepEqual(lines.map(l => l.member.name), ['Adam', 'Petr'])
  const petr = lines[1]
  assert.equal(petr.hours, 16); assert.equal(petr.days, 2)
  assert.equal(petr.result.gross, 2000 + 2400)
  assert.deepEqual(petr.result.byProject, { p: 2000, q: 2400 })
  assert.equal(petr.result.employee.withholding, true)
  const t = m.totals(lines)
  assert.equal(t.gross, 4400 + 4000); assert.equal(t.employerCost, 4400 + 4000); assert.equal(t.hours, 26)
  const snap = m.snapshotOf('2027-01-01', 2, lines)
  assert.equal(snap.version, 2); assert.equal(snap.lines.length, 2); assert.equal(snap.totals.gross, 8400)
})

test('accountant CSV: header, ; separated, quotes names with ;, CRLF', () => {
  const lines = m.payLines('2027-01-01', [{ id: 'a', name: 'Novák; Jan', engagement: 'hpp', tax_declaration: true, hourly_rate_cents: 25000 }],
    [{ member_id: 'a', project_id: 'p', work_date: '2027-01-04', hours: 160, rate_cents: null }])
  const csv = m.accountantCsv('2027-01-01', 1, lines)
  const rows = csv.trimEnd().split('\r\n')
  assert.equal(rows.length, 2)
  assert.match(rows[0], /^měsíc;verze;jméno;forma;hodiny/)
  assert.match(rows[1], /^2027-01;1;"Novák; Jan";hpp;160;1;40000;2840;1800;3430;ne;31930;9920;3600;0;53520;/)
})

test('month states: draft edits and checks, checked pays or reopens, paid only reopens', () => {
  assert.deepEqual(m.monthActions('draft'), ['fill', 'edit', 'check'])
  assert.deepEqual(m.monthActions('checked'), ['pay', 'reopen'])
  assert.deepEqual(m.monthActions('paid'), ['reopen'])
})

test('migration: owner-only, month lock, rate snapshot, daily limit, transitions; screen wired', async () => {
  const sql = await readFile('supabase/migrations/20261227100000_payroll_worklogs.sql', 'utf8')
  for (const s of ["payroll_month_locked", "daily_hours_limit", "payroll_bad_transition", "snapshot_required", "engagement in ('osvc', 'dpp', 'hpp', 'fuska')",
    'crew_worklogs_owner', 'payroll_months_owner', "m.role = 'OWNER'", 'new.version := old.version + 1', 'select c.hourly_rate_cents into new.rate_cents'])
    assert.ok(sql.includes(s), s)
  const ws = await readFile('src/features/finance/FinanceWorkspace.tsx', 'utf8')
  assert.match(ws, /<PayrollMonth /)
  assert.match(await readFile('src/app/Dashboard.tsx', 'utf8'), /active === 'finance' && [^\n]*<FinanceWorkspace /)
  const screen = await readFile('src/features/crew/PayrollMonth.tsx', 'utf8')
  assert.match(screen, /Попередній розрахунок/)
  assert.ok(screen.split('\n').length <= 600)
})

test('travel compensation joins the pay line: employees only, per day, in the totals and the CSV', () => {
  const policy = { ...tr.DEFAULT_TRAVEL_POLICY, stravne: true, stravneLevel: 'max' }
  const members = [{ id: 'a', name: 'Jan', engagement: 'hpp', tax_declaration: true, hourly_rate_cents: 25000 }, { id: 'b', name: 'Ola', engagement: 'osvc', hourly_rate_cents: 40000 }]
  const logs = [{ member_id: 'a', project_id: 'p', work_date: '2027-01-04', hours: 5, rate_cents: null }, { member_id: 'a', project_id: 'q', work_date: '2027-01-04', hours: 4, rate_cents: null },
    { member_id: 'a', project_id: 'p', work_date: '2027-01-05', hours: 8, rate_cents: null }, { member_id: 'b', project_id: 'p', work_date: '2027-01-04', hours: 8, rate_cents: null }]
  const lines = m.payLines('2027-01-01', members, logs, policy)
  const jan = lines.find(l => l.member.id === 'a'), ola = lines.find(l => l.member.id === 'b')
  assert.equal(jan.days, 2); assert.equal(jan.travel, 192 + 192); assert.equal(jan.travelSource, 'vyhláška č. 301/2026 Sb.')
  assert.equal(ola.travel, 0)
  assert.equal(m.totals(lines).travel, 384)
  assert.match(m.accountantCsv('2027-01-01', 1, lines), /;384;/)
})

test('first run: empty crew offers add and example; the example is never saved and shows every form', async () => {
  const d = await server.ssrLoadModule('/src/domain/payrollDemo.ts')
  const logs = d.demoMonth('2026-12-01', '2026-12-27')
  assert.ok(logs.every(l => l.work_date >= '2026-12-01' && l.work_date <= '2026-12-27' && ![0, 6].includes(new Date(l.work_date + 'T12:00:00Z').getUTCDay())))
  const lines = m.payLines('2026-12-01', d.DEMO_MEMBERS, logs)
  assert.deepEqual(lines.map(l => l.member.engagement).sort(), ['dpp', 'fuska', 'hpp', 'osvc'])
  assert.ok(lines.find(l => l.member.engagement === 'dpp').result.gross < 12000)
  const screen = await readFile('src/features/crew/PayrollMonth.tsx', 'utf8')
  assert.match(screen, /Додати першого працівника/); assert.match(screen, /Показати на прикладі/); assert.match(screen, /нічого не зберігається/)
  assert.match(screen, /const actions = state && !demo \?/)
})

test('no form chosen: "на руки" is not counted as 0 — totals say how many people still need a form', () => {
  const members = [{ id: 'd', name: 'Dima', engagement: null, hourly_rate_cents: 20000, active: true }]
  const logs = [{ member_id: 'd', project_id: 'p', work_date: '2026-12-01', hours: 10, rate_cents: null }]
  const t = m.totals(m.payLines('2026-12-01', members, logs))
  assert.equal(t.unset, 1)
  assert.equal(t.gross, 2000)
})
