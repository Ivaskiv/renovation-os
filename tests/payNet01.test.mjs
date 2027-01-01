import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { czIban, spd, vsFrom, cashCheck, CASH_LIMIT_CENTS } from '../src/domain/payments.ts'
import { buildNet } from '../src/domain/netIncome.ts'

test('QR Platba: Czech account → IBAN (known example), SPD string', () => {
  assert.equal(czIban('19-2000145399/0800'), 'CZ6508000000192000145399')
  assert.equal(czIban('CZ65 0800 0000 1920 0014 5399'), 'CZ6508000000192000145399')
  assert.equal(czIban('CZ6608000000192000145399'), null); assert.equal(czIban('abc'), null)
  assert.equal(spd({ iban: 'CZ6508000000192000145399', amountCents: 1200050, message: 'Faktura*1', vs: vsFrom('FV-2027/004') }), 'SPD*1.0*ACC:CZ6508000000192000145399*AM:12000.50*CC:CZK*MSG:Faktura 1*X-VS:2027004')
})
test('cash: 270 000 Kč a day to one person', () => {
  assert.equal(CASH_LIMIT_CENTS, 27000000)
  assert.equal(cashCheck(20000000, 7000000), 'ok'); assert.equal(cashCheck(20000000, 7000001), 'over_limit')
  const sql = readFileSync('supabase/migrations/20270101160000_payouts_net.sql', 'utf8')
  assert.match(sql, /> 27000000 then raise exception 'cash_limit'/); assert.match(sql, /'VPD-'/); assert.match(sql, /c:r:/)
})
test('payroll: an advance started but not paid is not subtracted', () => {
  assert.match(readFileSync('src/domain/payrollMonth.ts', 'utf8'), /!\(x\.source === 'owner' && !x\.paid_on\)/)
})
test('net income: subcontractor, addenda, fixed costs, tax; pilot electrics shows the loss', () => {
  const report = [{ id: 'p', name: 'ПІЛОТ', customer: '', workStatus: '', contractCents: 8430000, invoicedCents: 0, paidCents: 0, hours: 0, laborCents: 0, ownCostsCents: 5400000, profitCents: 0, marginPct: null, noRateHours: 0, receiptsCents: 0 }]
  const subs = [{ projectId: 'p', memberId: 'r', priceCents: 6000000, status: 'in_progress', invoices: [] }]
  const addenda = [{ projectId: 'p', customerCents: 1500000, costCents: 350000, subCents: 800000, status: 'approved', approvedAt: '2027-01-10', invoiced: false, code: 'D1' }]
  const n = buildNet(report, subs, addenda, { legalForm: 'sro', taxPct: null, overheads: [{ title: 'Účetní', cents: 300000 }] }, 'all', { today: '2027-01-20', firstMonth: '2027-01', noRateHours: 0, vatPayer: false })
  // 84 300 + 15 000 − 54 000 − 60 000 − 3 500 = −18 200 (the D1 sub price is already in the subcontract price after approval)
  assert.equal(n.total.objectsProfitCents, -1820000); assert.equal(n.total.overheadsCents, 300000); assert.equal(n.total.taxCents, 0)
  assert.equal(n.total.netCents, -2120000); assert.deepEqual(n.losing, ['ПІЛОТ']); assert.ok(n.gaps.includes('addenda_unbilled'))
  const u = buildNet(report, [], [], { legalForm: 'unknown', taxPct: null, overheads: [] }, 'all', { today: '2027-01-20', firstMonth: '2027-01', noRateHours: 3, vatPayer: true })
  assert.deepEqual(u.gaps, ['no_rate', 'no_tax', 'no_overheads', 'vat_payer'])
})
test('net page wired in «Гроші»', () => {
  assert.match(readFileSync('src/domain/navGroups.ts', 'utf8'), /sections: \['invoices', 'reports', 'net'\]/)
  assert.match(readFileSync('src/app/Dashboard.tsx', 'utf8'), /active === 'net' && .*<NetIncomeWorkspace/)
})
