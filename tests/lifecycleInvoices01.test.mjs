import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { invoiceSlots, invoiceTotals, lifecycleError } from '../src/features/objectScreen/useLifecycle.ts'
import { invoiceDocKind, invoiceHtml, czk } from '../src/features/objectScreen/invoicePdf.ts'

const sql = readFileSync(new URL('../supabase/migrations/20261212200000_project_lifecycle_invoices.sql', import.meta.url), 'utf8')
const freeze = readFileSync(new URL('../supabase/migrations/20261212201000_freeze_approved_price.sql', import.meta.url), 'utf8')
const screen = readFileSync(new URL('../src/features/objectScreen/ObjectScreen.tsx', import.meta.url), 'utf8')

const snap = (vat = 'NON_PAYER') => ({ supplier: { legal_name: 'Stavby <s.r.o.>', ico: '12345678', vat_status: vat, bank_account: '123/0100', street: 'Hlavní 1', city: 'Praha', postal_code: '11000' }, customer: { name: 'Jana', address: 'Čakovice' }, project: { name: '3+kk', estimate_version: 2 }, contract_cents: 23350000, invoiced_before_cents: 9340000 })
const inv = (o = {}) => ({ id: 'i1', number: '2026-0001', kind: 'advance', title: 'Záloha', amount_cents: 9340000, issued_on: '2026-12-12', due_on: '2026-12-26', paid_on: null, status: 'issued', variable_symbol: '20260001', snapshot: snap(), ...o })

test('state machine and invoice rules live only in owner-checked security definer functions', () => {
  for (const fn of ['set_project_lifecycle', 'create_project_invoice', 'set_project_invoice_status']) {
    assert.match(sql, new RegExp(`function public\\.${fn}\\([\\s\\S]*?security definer set search_path = ''`))
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated`))
  }
  assert.match(sql, /m\.role = 'OWNER'/)
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*project_invoices/)
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*project_events/)
  assert.match(sql, /lifecycle_revision <> p_expected_revision then raise exception 'conflict' using errcode = '40001'/)
  assert.match(sql, /v_invoiced \+ v_amount > v_price/)
  assert.match(sql, /pg_advisory_xact_lock/)
  assert.match(sql, /'invoices_exist'/)
  assert.match(freeze, /new\.approved_contract_cents := public\.project_document_cents/)
})

test('totals ignore cancelled invoices and slots drive the next action', () => {
  const list = [inv({ status: 'paid', paid_on: '2026-12-13' }), inv({ id: 'i2', amount_cents: 5000000, status: 'cancelled' }), inv({ id: 'i3', amount_cents: 4000000, due_on: '2000-01-01' })]
  const t = invoiceTotals(list, 23350000)
  assert.equal(t.invoiced, 13340000); assert.equal(t.paid, 9340000); assert.equal(t.left, 10010000); assert.equal(t.overdue.length, 1)
  assert.deepEqual(invoiceSlots(list, 23350000), ['paid', 'issued', 'draft'])
  assert.deepEqual(invoiceSlots([], 23350000), ['draft'])
  assert.deepEqual(invoiceSlots([inv({ amount_cents: 23350000, status: 'paid', paid_on: '2026-12-13' })], 23350000), ['paid'])
})

test('database errors become owner-readable messages', () => {
  assert.match(lifecycleError({ code: '40001', message: 'conflict' }), /Оновіть/)
  assert.match(lifecycleError({ message: 'company_profile_incomplete' }), /IČO/)
  assert.match(lifecycleError({ message: 'amount_exceeds_contract' }), /залишок/)
})

test('invoice document follows VAT status and escapes snapshot text', () => {
  const html = invoiceHtml(inv())
  assert.match(html, /Zálohová faktura/); assert.match(html, /Dodavatel není plátcem DPH/); assert.match(html, /20260001/)
  assert.match(html, /Stavby &lt;s\.r\.o\.&gt;/); assert.doesNotMatch(html, /<s\.r\.o\.>/)
  assert.ok(html.includes(czk(9340000)))
  assert.equal(invoiceDocKind(inv({ snapshot: snap('PAYER') })), 'advance_request')
  assert.match(invoiceHtml(inv({ snapshot: snap('PAYER') })), /Není daňovým dokladem/)
  assert.equal(invoiceDocKind(inv({ kind: 'final', snapshot: snap('UNKNOWN') })), 'blocked')
  assert.throws(() => invoiceHtml(inv({ kind: 'final', snapshot: snap('PAYER') })))
  assert.match(invoiceHtml(inv({ kind: 'final' })), /již fakturováno/)
})

test('object screen uses the real lifecycle instead of blocked placeholders', () => {
  assert.doesNotMatch(screen, /BLOCKED\.send|BLOCKED\.start/)
  assert.match(screen, /run\('approve'/); assert.match(screen, /run\('start'/); assert.match(screen, /lc\.issue\(/)
  assert.match(screen, /readOnly=\{locked\}/)
})
