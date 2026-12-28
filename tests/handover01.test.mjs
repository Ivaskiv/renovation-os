import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const d = await server.ssrLoadModule('/src/domain/handover.ts')
const pdf = await server.ssrLoadModule('/src/features/handover/handoverPdf.ts')
test.after(() => server.close())
const H = (o) => ({ id: 'h', project_id: 'p', number: 1, kind: 'final', status: 'draft', handed_on: '2026-12-28', works: [], defects: [], note: '', signed_on: null, signed_by: null, signed_via: null, ...o })
const D = (o) => ({ id: 'd' + Math.random(), text: 'Spára', due_on: null, fixed_on: null, ...o })

test('works come from estimate items with their section; sections and notes are skipped', () => {
  const doc = { rows: { work: [{ kind: 'section', description: 'Koupelna' }, { kind: 'item', description: 'Obklad', quantity: '24', unit: 'm²' }, { kind: 'note', description: 'pozn.' }, { description: ' ', quantity: '1' }, { description: 'Úklid', quantity: '', unit: 'paušál', category: 'Konec' }] } }
  assert.deepEqual(d.handoverWorks(doc), [{ name: 'Obklad', qty: '24', unit: 'm²', group: 'Koupelna' }, { name: 'Úklid', qty: '', unit: 'paušál', group: 'Konec' }])
})

test('state per object: none → draft → signed with defects → accepted', () => {
  assert.equal(d.handoverState([]), 'none')
  assert.equal(d.handoverState([H({})]), 'draft')
  assert.equal(d.handoverState([H({ kind: 'partial', status: 'signed' })]), 'draft')
  assert.equal(d.handoverState([H({ status: 'signed', defects: [D({}), D({ fixed_on: '2026-12-29' })] })]), 'defects')
  assert.equal(d.handoverState([H({ status: 'signed', defects: [D({ fixed_on: '2026-12-29' })] })]), 'accepted')
})

test('final invoice waits for a signed final protocol; open defects are counted, not blocking', () => {
  assert.deepEqual(d.finalInvoiceReady([H({})]), { ready: false, openDefects: 0 })
  assert.deepEqual(d.finalInvoiceReady([H({ status: 'signed', defects: [D({})] })]), { ready: true, openDefects: 1 })
  assert.equal(d.nextNumber([H({ number: 1 }), H({ number: 3 })]), 4)
  assert.equal(d.lateDefects(H({ defects: [D({ due_on: '2026-12-20' }), D({ due_on: '2027-01-05' }), D({ due_on: '2026-12-01', fixed_on: '2026-12-02' })] }), '2026-12-28'), 1)
  assert.equal(d.newDefect('  Dořezat   silikon ', '', 'x').text, 'Dořezat silikon')
})

test('PDF in Czech: works through the DNA dictionary, verdict «s výhradami», escapes, ДЕМО watermark', () => {
  const p = { id: 'p', name: 'Kralupy 2', customer: 'Novák <b>', contact: '', address: 'Kralupy', workStatus: 'finished', works: [] }
  const h = H({ status: 'signed', signed_on: '2026-12-28', signed_by: 'Jan Novák', signed_via: 'paper', works: [{ name: 'Шпаклювання стін', qty: '40', unit: 'm²', group: '' }], defects: [D({ text: 'Silikon' })] })
  const html = pdf.handoverHtml(h, p, { legal_name: 'Firma s.r.o.', ico: '123' }, { 'Шпаклювання стін': 'Stěrkování stěn' }, false)
  assert.match(html, /Předávací protokol/); assert.match(html, /Stěrkování stěn/); assert.match(html, /s výhradami/)
  assert.match(html, /Novák &lt;b&gt;/); assert.doesNotMatch(html, /DEMO · VZOR/)
  assert.match(pdf.handoverHtml(H({ kind: 'partial' }), p, null, {}, true), /Dílčí předávací protokol[\s\S]*DEMO · VZOR|DEMO · VZOR[\s\S]*Dílčí/)
})

test('migration: owner-only RLS, signed protocols frozen, no drops', () => {
  const sql = readFileSync('supabase/migrations/20261228180000_project_handovers.sql', 'utf8')
  assert.match(sql, /enable row level security/); assert.match(sql, /m\.role = 'OWNER'/)
  assert.match(sql, /handover_signed/); assert.doesNotMatch(sql, /drop table|drop function/i)
})
