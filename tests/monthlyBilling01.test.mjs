import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const b = await server.ssrLoadModule('/src/domain/monthlyBilling.ts')
test.after(() => server.close())

const P = { id: 'p', name: 'Kralupy', contractCents: 40000000, workStatus: 'in_progress', totalDays: 100 }
const inv = (o) => ({ projectId: 'p', number: '2026-0001', kind: 'progress', amountCents: 1000000, status: 'issued', issuedOn: '2026-11-03', dueOn: '2026-11-17', periodMonth: null, ...o })

test('month dates: end, next month, issue by the 15th', () => {
  assert.equal(b.monthEnd('2026-02-01'), '2026-02-28')
  assert.equal(b.monthEnd('2028-02-01'), '2028-02-29')
  assert.equal(b.nextMonth('2026-12-01'), '2027-01-01')
  assert.equal(b.issueDeadline('2026-12-01'), '2027-01-15')
  assert.equal(b.monthName('2026-12-01', true), 'грудень 2026')
})

test('finished month with work and no invoice → suggestion = share of contract; current month waits', () => {
  const work = [{ projectId: 'p', month: '2026-11-01', days: 25 }, { projectId: 'p', month: '2026-12-01', days: 30 }]
  const s = b.monthlySuggestions([P], [], work, '2026-12-27')
  assert.equal(s.length, 1)
  assert.deepEqual({ month: s[0].month, amount: s[0].amountCents, deadline: s[0].deadline, overdue: s[0].overdue }, { month: '2026-11-01', amount: 10000000, deadline: '2026-12-15', overdue: true })
  const jan = b.monthlySuggestions([P], [], work, '2027-01-05')
  assert.deepEqual(jan.map(x => [x.month, x.amountCents, x.overdue]), [['2026-11-01', 10000000, true], ['2026-12-01', 12000000, false]])
})

test('a month already invoiced is skipped; advances count against what is left; never above the contract', () => {
  const work = [{ projectId: 'p', month: '2026-10-01', days: 30 }, { projectId: 'p', month: '2026-11-01', days: 80 }]
  const s = b.monthlySuggestions([P], [inv({ periodMonth: '2026-10-01', amountCents: 12000000 }), inv({ kind: 'advance', amountCents: 20000000 })], work, '2026-12-27')
  assert.deepEqual(s.map(x => [x.month, x.amountCents]), [['2026-11-01', 8000000]])
  assert.equal(b.monthlySuggestions([P], [inv({ kind: 'final', amountCents: 40000000 })], work, '2026-12-27').length, 0)
  assert.equal(b.monthlySuggestions([P], [inv({ periodMonth: '2026-11-01', status: 'cancelled' })], work, '2026-12-27').length, 2)
})

test('unknown size of the job → month is still listed, the owner types the amount', () => {
  const s = b.monthlySuggestions([{ ...P, totalDays: null }], [], [{ projectId: 'p', month: '2026-11-01', days: 5 }], '2026-12-27')
  assert.equal(s[0].amountCents, null)
  assert.equal(s[0].share, null)
})

test('calendar: overdue first, then by date; only payments due within 45 days', () => {
  const s = b.monthlySuggestions([P], [], [{ projectId: 'p', month: '2026-12-01', days: 10 }], '2027-01-02')
  const cal = b.billingCalendar(s, [inv({ number: 'A', dueOn: '2026-12-30' }), inv({ number: 'B', dueOn: '2027-01-10' }), inv({ number: 'C', dueOn: '2027-03-30' }), inv({ number: 'D', dueOn: '2026-12-20', status: 'paid' })], new Map([['p', 'Kralupy']]), '2027-01-02')
  assert.deepEqual(cal.map(c => c.kind + ':' + (c.kind === 'due' ? c.number : c.month) + ':' + c.overdue), ['due:A:true', 'due:B:false', 'issue:2026-12-01:false'])
})

test('PDF of a monthly invoice shows DUZP = last day of the month and the period', async () => {
  const pdf = await server.ssrLoadModule('/src/features/objectScreen/invoicePdf.ts')
  const party = { legal_name: 'Firma s.r.o.', ico: '12345678', vat_status: 'NON_PAYER', bank_account: '123/0100' }
  const html = pdf.invoiceHtml({ id: 'i', number: '2027-0001', kind: 'progress', title: 'Průběžná faktura za 02/2028', amount_cents: 100000, issued_on: '2028-03-05', due_on: '2028-03-19', paid_on: null, status: 'issued', variable_symbol: '20270001',
    snapshot: { supplier: party, customer: { name: 'Klient' }, project: { name: 'Kralupy' }, contract_cents: 1000000, invoiced_before_cents: 0, period_month: '2028-02-01' } })
  assert.match(html, /Datum uskutečnění plnění:<\/span><b>29\. 2\. 2028/)
  assert.match(html, /Období plnění:<\/span><b>1\. 2\. 2028 – 29\. 2\. 2028/)
  const plain = pdf.invoiceHtml({ id: 'i', number: '2027-0002', kind: 'advance', title: 'Záloha', amount_cents: 100000, issued_on: '2028-03-05', due_on: '2028-03-19', paid_on: null, status: 'issued', variable_symbol: '1', snapshot: { supplier: party, customer: { name: 'K' }, project: { name: 'K' }, contract_cents: 1, invoiced_before_cents: 0 } })
  assert.doesNotMatch(plain, /Období plnění/)
})
