import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { collectOwnerTerms, ownerTermsMap, untranslated, displayOwnerTerm, filterDnaTerms, aiCandidates } from '../src/domain/i18n/dna.ts'
import { createHandler } from '../supabase/functions/translate-terms/core.ts'

test('DNA collects distinct Cyrillic group, work and material terms, not totals or Latin data', () => {
  const doc = { rows: { work: [
    { kind: 'section', description: ' Демонтаж і підготовка ' },
    { kind: 'item', description: 'Плитка', category: 'Оздоблення', materialDetail: { items: [{ name: 'Клей' }] } },
    { kind: 'item', description: ' плитка ' }, { kind: 'item', description: 'Praha' }, { kind: 'item', description: '  ' },
    { kind: 'total', description: 'Разом' }],
    materials: [{ kind: 'item', description: 'Клей' }, { kind: 'item', description: 'Цемент' }] } }
  const original = JSON.stringify(doc)
  assert.deepEqual(collectOwnerTerms(doc), ['Демонтаж і підготовка', 'Плитка', 'Оздоблення', 'Клей', 'Цемент'])
  const rows = [{ ua: 'Демонтаж і підготовка', cs: ' Demolice a příprava ' }, { ua: 'Плитка', cs: ' ' }]
  assert.deepEqual(ownerTermsMap(rows), { 'Демонтаж і підготовка': 'Demolice a příprava' })
  assert.deepEqual(untranslated(['ДЕМОНТАЖ І ПІДГОТОВКА', 'Плитка', 'Клей'], rows), ['Плитка', 'Клей'])
  assert.equal(displayOwnerTerm(doc.rows.work[0].description, 'cz', ownerTermsMap(rows)), ' Demolice a příprava ')
  assert.equal(displayOwnerTerm('Кімната', 'cz', ownerTermsMap(rows)), 'Кімната', 'no UI dictionary fallback')
  assert.equal(JSON.stringify(doc), original)
})

test('filters and AI candidates respect protection of owner rows', () => {
  const rows = [{ ua: 'Клей', cs: 'Lepidlo', source: 'ai', verified: false }, { ua: 'Плитка', cs: '', source: 'ai', verified: false }, { ua: 'Фарба', cs: '', source: 'owner', verified: true }]
  assert.equal(filterDnaTerms(rows, 'missing', '').length, 2)
  assert.equal(filterDnaTerms(rows, 'unverified', 'lepidlo').length, 1)
  assert.deepEqual(aiCandidates(rows), ['Плитка'])
})

test('DNA migration enables OWNER-only RLS and atomic conflict guard', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url)
  const sql = readFileSync(new URL(readdirSync(dir).find(x => x.endsWith('_tenant_dna_terms.sql')), dir), 'utf8')
  assert.match(sql, /alter table public\.tenant_dna_terms enable row level security/i)
  assert.match(sql, /for all to authenticated[\s\S]*using \(exists[\s\S]*m\.role = 'OWNER'[\s\S]*with check \(exists[\s\S]*m\.role = 'OWNER'/i)
  assert.match(sql, /revoke all on public\.tenant_dna_terms from public, anon, authenticated/i)
  assert.match(sql, /on conflict \(tenant_id, lower\(ua\)\) do update[\s\S]*where not d\.verified and d\.source = 'ai' and excluded\.cs <> ''/i)
})

const tenantId = '11111111-1111-4111-8111-111111111111'
const request = (terms = ['Плитка']) => new Request('http://local/translate-terms', { method: 'POST', headers: { authorization: 'Bearer test', 'content-type': 'application/json' }, body: JSON.stringify({ tenantId, terms }) })
test('translation endpoint authenticates, limits payload, validates provider and handles missing config and timeout', async () => {
  let writes = 0
  const deps = { authorize: async () => 'owner', configured: true, generate: async () => ({ Плитка: 'Dlažba' }), save: async (_, tenant, result) => { assert.equal(tenant, tenantId); assert.deepEqual(result, { Плитка: 'Dlažba' }); writes++ } }
  assert.equal((await createHandler({ ...deps, authorize: async () => 'forbidden' })(request())).status, 403)
  const absent = await createHandler({ ...deps, configured: false })(request())
  assert.equal(absent.status, 503)
  assert.equal((await absent.json()).error, 'provider_not_configured')
  assert.equal((await createHandler(deps)(request(Array(51).fill('Плитка')))).status, 400)
  assert.equal((await createHandler(deps)(request(['x'.repeat(201)]))).status, 400)
  assert.equal((await createHandler({ ...deps, generate: async () => ({ injected: 'bad' }) })(request())).status, 502)
  assert.equal((await createHandler({ ...deps, timeoutMs: 5, generate: () => new Promise(() => {}) })(request())).status, 504)
  assert.equal(writes, 0)
  assert.equal((await createHandler(deps)(request())).status, 200)
  assert.equal(writes, 1)
})
