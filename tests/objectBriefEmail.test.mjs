// FIX-OBJECT-FIELDS-01: email validation for the object brief, contact join, budget normalisation and the brief lock rule.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isValidEmail, normalizeEmail } from '../src/domain/email.ts'
import { applyBriefDraft, briefDraftOf, briefLocked, joinContact } from '../src/domain/objectScreenAdapter.ts'

test('valid emails', () => {
  for (const value of ['vira@example.com', 'name@example.cz', 'a.b+tag@sub.domain.eu', 'x_y-z@firma-stavby.cz']) assert.equal(isValidEmail(value), true, value)
})
test('invalid emails', () => {
  for (const value of ['', ' ', 'vira', 'vira@', '@example.com', 'vira@example', 'vira@@example.com', 'vi ra@example.com', 'vira@exa mple.com', 'vira@example..com', 'vira@.example.com', 'a@b.cz, c@d.cz', 'a@b.cz;c@d.cz']) assert.equal(isValidEmail(value), false, JSON.stringify(value))
})
test('spaces at the edges are trimmed, not rejected', () => {
  assert.equal(isValidEmail('  vira@example.com  '), true)
  assert.equal(normalizeEmail('  vira@example.com\t'), 'vira@example.com')
})
test('capital letters are accepted and kept as typed', () => {
  assert.equal(isValidEmail('Vira.Ivaskiv@Example.COM'), true)
  assert.equal(normalizeEmail('Vira@Example.com'), 'Vira@Example.com')
})
test('contact column: untouched pair keeps stored text, edits are joined', () => {
  assert.equal(joinContact('+420 777 111 222; old@x.cz', '+420 777 111 222', 'old@x.cz'), '+420 777 111 222; old@x.cz')
  assert.equal(joinContact('+420 777 111 222', '+420 777 111 222', 'vira@example.com'), '+420 777 111 222, vira@example.com')
  assert.equal(joinContact('old@x.cz', '', ''), '')
})
test('budget typed with spaces or a comma is stored as a number string; foreign currency budget is left alone', () => {
  const brief = { customer_contact: '', project_address: '', area_m2: '', rooms: '', material_purchasing_responsibility: '', delivery_responsibility: '', requested_start_date: '', requested_end_date: '', customer_budget: '', customer_budget_currency: '' }
  assert.equal(applyBriefDraft(brief, { ...briefDraftOf(brief), budget: '350 000,50' }).customer_budget, '350000.50')
  const eur = { ...brief, customer_budget: '1000', customer_budget_currency: 'EUR' }
  assert.equal(briefDraftOf(eur).budget, '')
  assert.equal(applyBriefDraft(eur, briefDraftOf(eur)).customer_budget, '1000')
})
test('sent, approved or rejected estimate locks the brief; draft does not', () => {
  const v = status => ({ version: { n: 1, status, sentAt: null }, approved: false })
  assert.equal(briefLocked(v('draft')), false)
  for (const status of ['sent', 'approved', 'rejected']) assert.equal(briefLocked(v(status)), true, status)
  assert.equal(briefLocked({ version: { n: 1, status: 'draft', sentAt: null }, approved: true }), true)
})
