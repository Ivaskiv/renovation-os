import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const r = await server.ssrLoadModule('/src/domain/reports.ts')
test.after(() => server.close())
const P = [
  { id: 'a', name: 'Kralupy 2', customer: 'Novák', contractCents: 10000000, ownCostsCents: 2000000, workStatus: 'in_progress' },
  { id: 'd', name: 'ДЕМО · Квартира', customer: '', contractCents: 9662000, ownCostsCents: 0, workStatus: 'in_progress' },
]
const I = [
  { projectId: 'a', amountCents: 3000000, status: 'paid', issuedOn: '2026-11-05', paidOn: '2026-11-12' },
  { projectId: 'a', amountCents: 2500000, status: 'issued', issuedOn: '2026-12-03', paidOn: null },
  { projectId: 'a', amountCents: 9900000, status: 'cancelled', issuedOn: '2026-12-04', paidOn: null },
  { projectId: 'd', amountCents: 2898600, status: 'paid', issuedOn: '2026-12-01', paidOn: '2026-12-02' },
]
const L = [
  { projectId: 'a', memberId: 'osvc', workDate: '2026-11-20', hours: 100, rateCents: 30000 },
  { projectId: 'a', memberId: 'hpp', workDate: '2026-12-10', hours: 10, rateCents: 20000 },
  { projectId: 'a', memberId: 'x', workDate: '2026-12-11', hours: 4, rateCents: null },
  { projectId: 'd', memberId: 'osvc', workDate: '2026-12-10', hours: 9, rateCents: 28000 },
]
const K = new Map([['osvc', 'osvc'], ['hpp', 'hpp']])

test('whole time: contract − labor (HPP with insurance) − own costs; ДЕМО and cancelled are out', () => {
  const rep = r.buildReport(P, I, L, K, 'all')
  assert.equal(rep.rows.length, 1)
  const a = rep.rows[0]
  assert.equal(a.invoicedCents, 5500000); assert.equal(a.paidCents, 3000000)
  assert.equal(a.laborCents, 3000000 + Math.round(10 * 20000 * 1.338))
  assert.equal(a.profitCents, 10000000 - a.laborCents - 2000000)
  assert.equal(a.noRateHours, 4); assert.equal(rep.total.noRateHours, 4)
})

test('month: invoiced in the month − labor of the month, no own costs', () => {
  const dec = r.buildReport(P, I, L, K, { month: '2026-12' }).rows[0]
  assert.equal(dec.invoicedCents, 2500000); assert.equal(dec.paidCents, 0)
  assert.equal(dec.ownCostsCents, 0); assert.equal(dec.profitCents, 2500000 - Math.round(10 * 20000 * 1.338))
  const nov = r.buildReport(P, I, L, K, { month: '2026-11' }).rows[0]
  assert.equal(nov.profitCents, 0); assert.equal(nov.marginPct, 0)
  assert.equal(r.buildReport(P, I, L, K, { month: '2026-10' }).rows.length, 0)
  const noInv = r.buildReport(P, I.filter(i => i.issuedOn < '2026-12'), L, K, { month: '2026-12' })
  assert.deepEqual(noInv.losing, []); assert.deepEqual(noInv.unbilled, ['Kralupy 2'])
})

test('losing objects are named; months list includes today', () => {
  const rep = r.buildReport([{ ...P[0], contractCents: 100 }], I, L, K, 'all')
  assert.deepEqual(rep.losing, ['Kralupy 2'])
  assert.deepEqual(r.reportMonths(I, L, '2027-01-02'), ['2027-01', '2026-12', '2026-11'])
})

test('CSV opens in Czech Excel: BOM, «;», decimal comma, total row, no formula injection', () => {
  const csv = r.reportCsv(r.buildReport([{ ...P[0], name: '=HYPERLINK("x")' }], I, L, K, 'all'), 'all', true)
  assert.ok(csv.startsWith('\ufeff'))
  const lines = csv.trim().split('\r\n')
  assert.equal(lines.length, 4)
  assert.match(lines[1], /^Об’єкт;Замовник;Договір, Kč/)
  assert.match(lines[2], /^"'=HYPERLINK\(""x""\)";Novák;100000;55000;30000;114;/)
  assert.match(lines[3], /^Разом;;/)
})

test('confirmed receipts: month own costs; whole time takes receipts when higher than the estimate', () => {
  const R = [{ projectId: 'a', amountCents: 400000, date: '2026-12-05' }, { projectId: 'a', amountCents: 2000000, date: '2026-11-20' }, { projectId: 'd', amountCents: 99900, date: '2026-12-05' }]
  const dec = r.buildReport(P, I, L, K, { month: '2026-12' }, R).rows[0]
  assert.equal(dec.ownCostsCents, 400000); assert.equal(dec.receiptsCents, 400000)
  assert.equal(dec.profitCents, 2500000 - Math.round(10 * 20000 * 1.338) - 400000)
  const all = r.buildReport(P, I, L, K, 'all', R).rows[0]
  assert.equal(all.receiptsCents, 2400000); assert.equal(all.ownCostsCents, 2400000)
  assert.equal(r.buildReport(P, I, L, K, 'all', R.slice(0, 1)).rows[0].ownCostsCents, 2000000)
  const onlyReceipt = r.buildReport(P, [], [], K, { month: '2026-12' }, R.slice(0, 1))
  assert.deepEqual(onlyReceipt.unbilled, ['Kralupy 2'])
})
