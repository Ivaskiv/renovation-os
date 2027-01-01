import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blockers, canMove, contractText, invoiceCanApprove, money, planMilestones, SC_MOVES, MS_MOVES, addWorkdays } from '../src/domain/subcontract.ts'

const sc = { id: 's', project_id: 'p', member_id: 'm', title: 'Elektro', scope_rows: [], price_cents: 8000000, advance_cents: 1000000, vat_mode: 'unknown', warranty_months: 24, penalty_per_day_cents: 50000, status: 'draft', agreed_at: null, done_at: null }
test('subcontract: status moves match the database guard', () => {
  assert.ok(canMove(SC_MOVES, 'draft', 'sent')); assert.ok(!canMove(SC_MOVES, 'draft', 'in_progress')); assert.ok(!canMove(SC_MOVES, 'cancelled', 'draft'))
  assert.ok(canMove(MS_MOVES, 'submitted', 'rejected')); assert.ok(!canMove(MS_MOVES, 'planned', 'accepted'))
  const sql = readFileSync('supabase/migrations/20270101120000_subcontracts.sql', 'utf8')
  for (const [from, tos] of Object.entries(SC_MOVES)) for (const to of tos) assert.match(sql, new RegExp(`\\('${from}','${to}'\\)`))
})
test('subcontract: 4 electrical milestones, sum = price, workdays only', () => {
  const m = planMilestones(8000000, '2027-01-04')
  assert.equal(m.length, 4); assert.equal(m.reduce((s, x) => s + x.price_cents, 0), 8000000)
  assert.equal(addWorkdays('2027-01-08', 1), '2027-01-11')
  assert.deepEqual(blockers(sc, [], 'agreed'), ['no_milestones'])
  assert.deepEqual(blockers(sc, m.map((x, i) => ({ ...x, id: 'x' + i, subcontract_id: 's', status: 'planned', note: null })), 'agreed'), [])
})
test('subcontract: invoice for a milestone only after acceptance; money left', () => {
  const ms = [{ id: 'a', subcontract_id: 's', position: 0, title: 'A', due_date: '2027-01-10', price_cents: 8000000, status: 'submitted', note: null }]
  const i = { id: 'i', subcontract_id: 's', milestone_id: 'a', kind: 'milestone', number: '1', amount_cents: 8000000, issued_on: null, due_on: null, status: 'received', paid_at: null }
  assert.equal(invoiceCanApprove(i, ms, { ...sc, status: 'in_progress' }), false)
  assert.equal(invoiceCanApprove(i, [{ ...ms[0], status: 'accepted' }], { ...sc, status: 'in_progress' }), true)
  assert.equal(money(sc, [{ ...i, kind: 'advance', amount_cents: 1000000, status: 'paid' }]).left, 7000000)
})
test('subcontract: contract in Czech says work for a result, not employment', () => {
  const t = contractText({ ...sc, vat_mode: 'reverse_charge' }, planMilestones(8000000, '2027-01-04').map((x, i) => ({ ...x, id: 'x' + i, subcontract_id: 's', status: 'planned', note: null })),
    { objednatel: { name: 'VIRASRO', ico: '123' }, zhotovitel: { name: 'Roman' }, object: 'Byt 3+kk', address: null, scope: ['Rozvody'], today: '2027-01-01' })
  assert.match(t, /SMLOUVA O DÍLO/); assert.match(t, /není zaměstnancem/); assert.match(t, /§ 92a/); assert.match(t, /výchozí revizi/)
  assert.doesNotMatch(t, /[іїєґ]/i)
})
test('subcontract: card on the object before the customer approved too (the offer and the visit come first)', () => {
  assert.match(readFileSync('src/features/objectScreen/ObjectScreen.tsx', 'utf8'), /\{view === 2 && <SubcontractCard onLabor=\{syncLabor\} onToCustomer=\{toCustomer\}[^\n]*\n\s*\{view === 2 && <SendCard/)
})
test('pilot 3kk: full capital renovation with 10 electrical rows and a separate revize', async () => {
  const { PILOT_WORKS, pilotTotal, PILOT_NAME } = await import('../src/domain/pilot3kk.ts')
  assert.match(PILOT_NAME, /^ПІЛОТ/)
  assert.equal(PILOT_WORKS.filter(w => w[0] === 'Електрика').length, 10)
  assert.ok(PILOT_WORKS.some(w => w[0] === 'Ревізія'))
  assert.ok(pilotTotal() > 300000)
  assert.match(readFileSync('src/features/objectScreen/SubcontractCard.tsx', 'utf8'), /!\/ревіз\|reviz\/i\.test/)
})
test('subcontract fixes: Czech contract lines, UA milestone names, no DEMO people, DB gate for invoices', async () => {
  const { translateCs } = await import('../src/domain/i18n/translate.ts')
  const { PILOT_WORKS, PILOT_NAME } = await import('../src/domain/pilot3kk.ts')
  for (const w of PILOT_WORKS) assert.doesNotMatch(translateCs(w[1]).text, /[а-яіїєґ]/i, w[1])
  assert.doesNotMatch(translateCs(PILOT_NAME).text, /[а-яіїєґ]/i)
  const { msTitle, ELECTRIC_3KK } = await import('../src/domain/subcontract.ts')
  assert.equal(msTitle(ELECTRIC_3KK[0].title, true), ELECTRIC_3KK[0].ua); assert.equal(msTitle(ELECTRIC_3KK[0].title, false), ELECTRIC_3KK[0].title)
  const card = readFileSync('src/features/objectScreen/SubcontractCard.tsx', 'utf8')
  assert.match(card, /!x\.is_demo/); assert.match(card, /translateCs\(x, terms\)/)
  assert.match(readFileSync('supabase/migrations/20270101130000_subcontract_invoice_gate.sql', 'utf8'), /sc_milestone_not_accepted/)
})
