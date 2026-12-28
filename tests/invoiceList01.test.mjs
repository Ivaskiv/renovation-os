import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const d = await server.ssrLoadModule('/src/domain/invoiceList.ts')
const pdf = await server.ssrLoadModule('/src/features/objectScreen/invoicePdf.ts')
test.after(() => server.close())
const T = '2026-12-28'
const inv = (o) => ({ id: o.number, projectId: 'p', projectName: 'Kralupy 2', kind: 'progress', title: '', amountCents: 100000, issuedOn: '2026-12-01', dueOn: '2026-12-15', paidOn: null, status: 'issued', ...o })
const LIST = [
  inv({ number: '2026-0001', status: 'paid', paidOn: '2026-12-10', amountCents: 300000 }),
  inv({ number: '2026-0002', dueOn: '2026-12-20', amountCents: 200000 }),
  inv({ number: '2026-0003', dueOn: '2027-01-05', issuedOn: '2026-12-22' }),
  inv({ number: '2026-0004', status: 'cancelled', amountCents: 999900 }),
  inv({ number: 'ДЕМО-0001', projectName: 'ДЕМО · Квартира Прага 9', dueOn: '2026-12-01', amountCents: 5000000 }),
]

test('state: paid, cancelled, overdue after due date, open until then', () => {
  assert.equal(d.invoiceState({ status: 'issued', dueOn: '2026-12-27' }, T), 'overdue')
  assert.equal(d.invoiceState({ status: 'issued', dueOn: T }, T), 'open')
  assert.equal(d.daysLate('2026-12-20', T), 8)
})

test('totals skip ДЕМО and cancelled; overdue is part of «очікуємо»', () => {
  const t = d.invoiceListTotals(LIST, T)
  assert.equal(t.issuedCents, 600000); assert.equal(t.paidCents, 300000); assert.equal(t.openCents, 300000)
  assert.equal(t.overdueCents, 200000); assert.equal(t.overdueCount, 1)
  assert.equal(t.count.all, 5); assert.equal(t.count.open, 3); assert.equal(t.count.overdue, 2)
})

test('«Очікують» lists overdue first, oldest due first; search and month narrow it', () => {
  assert.deepEqual(d.filterInvoices(LIST, 'open', '', T).map(i => i.number), ['ДЕМО-0001', '2026-0002', '2026-0003'])
  assert.deepEqual(d.filterInvoices(LIST, 'all', 'кралупи', T).length, 0)
  assert.deepEqual(d.filterInvoices(LIST, 'all', 'kralupy', T).length, 4)
  assert.deepEqual(d.filterInvoices(LIST, 'paid', '', T).map(i => i.number), ['2026-0001'])
  assert.deepEqual(d.issueMonths([inv({ issuedOn: '2026-11-03' }), inv({})]), ['2026-12', '2026-11'])
})

test('ДЕМО invoice PDF carries a VZOR watermark; a real one does not', () => {
  const base = { id: 'x', number: 'ДЕМО-0001', kind: 'advance', title: 'Záloha', amount_cents: 100, issued_on: T, due_on: T, paid_on: null, status: 'issued', variable_symbol: '0',
    snapshot: { supplier: { legal_name: 'X', ico: '1', vat_status: 'NON_PAYER' }, customer: { name: 'Y' }, project: { name: 'Z' }, contract_cents: 100, invoiced_before_cents: 0 } }
  assert.match(pdf.invoiceHtml({ ...base, snapshot: { ...base.snapshot, demo: true } }), /DEMO · VZOR/)
  assert.doesNotMatch(pdf.invoiceHtml(base), /DEMO · VZOR/)
})
