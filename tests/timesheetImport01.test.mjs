import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const t = await server.ssrLoadModule('/src/domain/timesheetImport.ts')
const m = await server.ssrLoadModule('/src/domain/payrollMonth.ts')
test.after(() => server.close())

/* Header dates copied from August, as in real sheets; the month must come from the sheet name. */
const head = (year, month, extra) => [null, null, ...Array.from({ length: 31 }, (_, i) => new Date(Date.UTC(year, month - 1, i + 1))), 'год', 'ЗП', ...extra]
const days = (map) => Array.from({ length: 31 }, (_, i) => map[i + 1] ?? null)
const sheets = [
  { sheet: 'Řaři', data: [head(2026, 8, ['ЗП+', 'ЗП без авансу', 'АВАНС', new Date(Date.UTC(2025, 7, 20))]),
    [200, 'DIMA', ...days({ 21: 10, 22: 8 }), 18, 3600, null, 1600, 2000, 2000],
    [350, 'VOLODIA', ...days({ 1: 6, 2: 10 }), 16, 5600, 500, 6100, 0]] },
  { sheet: 'srpen', data: [head(2026, 8, ['ЗП без авансу', 'АВАНС', new Date(Date.UTC(2026, 7, 11)), new Date(Date.UTC(2026, 7, 14))]),
    [220, 'SLAVKO', ...days({ 1: 10, 3: 10 }), 21, 4400, 0, 4000, 3000, 1000],
    [200, 'NAZAR', ...days({ 1: 10 }), 10, 2000, 0, 0]] },
  { sheet: 'вересень', data: [head(2026, 9, ['ЗП без авансу', 'АВАНС']), [200, 'Narar', ...days({}), 0, 0, 0, 0], [350, 'Volodymyr', ...days({}), 0, 0, 0, 0]] },
  { sheet: 'kralupy', data: [['Kategorie', 'Druh práce', 'Cena za jednotku', 'Mn.', 'Jednotky měření', 'Cena'], [null, null, null, null, null, 1000]] },
]

test('month from the sheet name, hours by day, sheet totals checked, advances and bonus read', () => {
  const r = t.parseTimesheets(sheets)
  assert.deepEqual(r.months.map(x => [x.sheet, x.month]), [['srpen', '2026-08-01'], ['Řaři', '2026-09-01']])
  const sep = r.months[1], dima = sep.people.find(p => p.name === 'DIMA')
  assert.deepEqual(dima.hours, { '2026-09-21': 10, '2026-09-22': 8 })
  assert.deepEqual(dima.advances, [{ amount: 2000, date: null }])
  assert.equal(sep.people.find(p => p.name === 'VOLODIA').bonus, 500)
  const aug = r.months[0], slavko = aug.people.find(p => p.name === 'SLAVKO')
  assert.deepEqual(slavko.issues, ['hours_mismatch'])
  assert.deepEqual(slavko.advances, [{ amount: 3000, date: '2026-08-11' }, { amount: 1000, date: '2026-08-14' }])
  assert.deepEqual(dima.issues, [])
})

test('people merged across months: case, one typo, same rate with the same start; empty template months only add names', () => {
  const r = t.parseTimesheets(sheets)
  assert.deepEqual(r.people.map(p => [p.name, p.rate]).sort(), [['Dima', 200], ['Nazar', 200], ['Slavko', 220], ['Volodia', 350]])
  assert.deepEqual(r.people.find(p => p.name === 'Nazar').aliases.sort(), ['NAZAR', 'Narar'])
  assert.equal(t.monthFromName('Řijen'), 10); assert.equal(t.monthFromName('Prosinec'), 12); assert.equal(t.monthFromName('červenec 2026'), 7); assert.equal(t.monthFromName('листопад'), 11)
  assert.equal(t.isTimesheet(sheets[3]), false)
})

test('advances and bonus reach the pay line: bonus joins gross, advances reduce what is left to pay', () => {
  const members = [{ id: 'v', name: 'Volodia', engagement: 'osvc', hourly_rate_cents: 35000 }]
  const logs = [{ member_id: 'v', project_id: null, work_date: '2026-09-01', hours: 6, rate_cents: 35000 }, { member_id: 'v', project_id: null, work_date: '2026-09-02', hours: 10, rate_cents: 35000 }]
  const payouts = [{ member_id: 'v', month: '2026-09-01', kind: 'bonus', amount_cents: 50000 }, { member_id: 'v', month: '2026-09-01', kind: 'advance', amount_cents: 200000 }]
  const [line] = m.payLines('2026-09-01', members, logs, undefined, payouts)
  assert.equal(line.hours, 16); assert.equal(line.result.gross, 6100); assert.equal(line.advances, 2000); assert.equal(line.toPay, 4100)
  assert.match(m.accountantCsv('2026-09-01', 1, [line]), /;2000;4100;/)
})

test('migration: hours without an object, one row per person/object/day, payouts locked with the month; import UI wired', async () => {
  const sql = await readFile('supabase/migrations/20261227140000_timesheet_import.sql', 'utf8')
  for (const s of ['alter column project_id drop not null', 'crew_worklogs_one_per_day', "'import'", 'new.project_id is not null and not exists', 'crew_payouts_owner', 'payroll_month_locked'])
    assert.ok(sql.includes(s), s)
  const screen = await readFile('src/features/crew/PayrollMonth.tsx', 'utf8')
  assert.match(screen, /<TimesheetImport /)
  const ui = await readFile('src/features/crew/TimesheetImport.tsx', 'utf8')
  assert.match(ui, /taken\.has\(id \+ d\)/); assert.match(ui, /status !== 'draft'/)
})
