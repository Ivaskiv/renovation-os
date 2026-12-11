// BRIEF-EDIT-01: the object-screen brief card saves through the existing save_project_brief function.
// Pure checks of the patch builder: only touched fields are sent, phone and email round-trip through customer_contact.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { briefPatchFromDraft, splitContact } from '../src/domain/objectScreenAdapter.ts'

const cur = { phone: '+420 777 123 456', email: '' }

test('untouched fields are not sent', () => {
  assert.deepEqual(briefPatchFromDraft(cur, {}, true), {})
  assert.deepEqual(Object.keys(briefPatchFromDraft(cur, { address: ' Praha 3 ' }, true)), ['project_address'])
  assert.equal(briefPatchFromDraft(cur, { address: ' Praha 3 ' }, true).project_address, 'Praha 3')
})

test('phone and email share customer_contact and round-trip', () => {
  const a = briefPatchFromDraft(cur, { email: 'vira@example.cz' }, true).customer_contact
  assert.equal(a, '+420 777 123 456, vira@example.cz')
  assert.deepEqual(splitContact(a), { phone: '+420 777 123 456', email: 'vira@example.cz' })
  assert.equal(briefPatchFromDraft(cur, { phone: '' }, true).customer_contact, '')
  assert.equal(briefPatchFromDraft({ phone: '', email: 'a@b.cz' }, { phone: '777' }, true).customer_contact, '777, a@b.cz')
})

test('purchase and delivery map to words the reader understands', () => {
  const p = briefPatchFromDraft(cur, { purchase: 'customer', delivery: 'supplier' }, true)
  assert.equal(p.material_purchasing_responsibility, 'замовник')
  assert.equal(p.delivery_responsibility, 'постачальник')
  assert.equal(briefPatchFromDraft(cur, { purchase: 'we', delivery: 'we' }, true).delivery_responsibility, 'підрядник')
})

test('budget: spaces and comma are normalised, currency defaults to CZK only when empty', () => {
  assert.deepEqual(briefPatchFromDraft(cur, { budget: '350 000,50' }, false), { customer_budget: '350000.50', customer_budget_currency: 'CZK' })
  assert.deepEqual(briefPatchFromDraft(cur, { budget: '350000' }, true), { customer_budget: '350000' })
  assert.deepEqual(briefPatchFromDraft(cur, { budget: '' }, false), { customer_budget: '' })
})

test('dates and measurements pass through as typed', () => {
  assert.deepEqual(briefPatchFromDraft(cur, { start: '2026-12-01', end: '2027-02-01', area: ' 39 ', rooms: '4' }, true),
    { requested_start_date: '2026-12-01', requested_end_date: '2027-02-01', area_m2: '39', rooms: '4' })
})
