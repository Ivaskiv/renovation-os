import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ADD_MOVES, addCode, addMargin, addWarnings, invoiceTitle, rowsCents, withAddenda } from '../src/domain/addenda.ts'
import { unpaidVatRisk } from '../src/domain/subcontract.ts'

test('addenda: D-number, margin of a surprise, loss and unpriced work flagged', () => {
  assert.equal(addCode(3), 'D3')
  const rows = [{ description: 'Nový přívod', quantity: '', unit: '', rate: '15000' }]
  assert.equal(rowsCents(rows), 1500000)
  assert.equal(addMargin({ customer_cents: 1500000, cost_cents: 350000, sub_cents: 800000 }), 350000)
  assert.deepEqual(addWarnings({ customer_cents: 0, cost_cents: 0, sub_cents: 800000, rows }), ['no_price'])
  assert.deepEqual(addWarnings({ customer_cents: 500000, cost_cents: 350000, sub_cents: 800000, rows }), ['loss'])
  assert.match(invoiceTitle({ number: 1, title: 'Nový přívod' }, 1), /^Vícepráce dle dodatku č\. D1 k rozpočtu v1: Nový přívod$/)
})
test('addenda: contract total = estimate + approved addenda; unbilled ones are listed', () => {
  const a = (n, status, c, inv = null) => ({ id: 'a' + n, project_id: 'p', number: n, title: 't', reason: 'other', rows: [], customer_cents: c, cost_cents: 0, sub_cents: 0, subcontract_id: null, proposed_by_member: null, status, invoice_id: inv, approved_at: null, created_at: '' })
  const s = withAddenda(10000000, [a(1, 'approved', 1500000), a(2, 'sent', 900000), a(3, 'approved', -200000, 'i')])
  assert.equal(s.total, 11300000); assert.equal(s.waiting, 1); assert.deepEqual(s.notInvoiced.map(x => x.number), [1])
  assert.deepEqual(ADD_MOVES.approved, [])
})
test('addenda: database guard mirrors the moves, freezes approved money, numbers never reused', () => {
  const sql = readFileSync('supabase/migrations/20270101140000_estimate_addenda.sql', 'utf8')
  for (const [from, tos] of Object.entries(ADD_MOVES)) for (const to of tos) assert.match(sql, new RegExp(`\\('${from}','${to}'\\)`))
  assert.match(sql, /addendum_frozen/); assert.match(sql, /grant select, insert, update on public\.estimate_addenda/)
  assert.match(sql, /\+ coalesce\(\(select sum\(a\.customer_cents\) from public\.estimate_addenda/)
})
test('§ 74b: unpaid subcontractor invoice flagged 2 weeks before 3 months after due date', () => {
  const i = (due) => ({ id: due, subcontract_id: 's', milestone_id: null, kind: 'milestone', number: null, amount_cents: 1, issued_on: null, due_on: due, status: 'approved', paid_at: null })
  assert.deepEqual(unpaidVatRisk([i('2027-01-10')], '2027-03-31').map(x => x.past), [false])
  assert.deepEqual(unpaidVatRisk([i('2026-12-01')], '2027-03-31').map(x => x.past), [true])
  assert.equal(unpaidVatRisk([i('2027-03-01')], '2027-03-31').length, 0)
})
test('addenda card on the object after approval', () => {
  assert.match(readFileSync('src/features/objectScreen/ObjectScreen.tsx', 'utf8'), /S\.approved && <AddendaCard/)
})
