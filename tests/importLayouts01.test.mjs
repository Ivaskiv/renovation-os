import { test } from 'node:test'
import assert from 'node:assert/strict'
import { previewSheet, detectLayout } from '../src/xlsxPreview.ts'
import { fetchGoogleFile, sourceUrl, allowedHost, handle } from '../supabase/functions/import-google-sheet/core.ts'

const sheet = (name, data) => ({ sheet: name, data })
test('owner sheet without "Kategorie" in A1 (brukivka) is recognised and reconciles', () => {
  const data = [[null, 'Druh práce', 'Cena za jednotku', 'Mn.', 'Jednotky měření', 'Cena'], [null, null, null, null, null, 8250], ['práce', null, null, null, null, 8250], ['práce', 'betonovani obrubniku', 250, 23, 'ks', 5750], ['práce', 'predelani trubek', 2500, null, null, 2500]]
  const p = previewSheet([sheet('brukivka', data)], 'brukivka')
  assert.equal(p.kind, 'legacy'); assert.equal(p.estimate, '8250')
  assert.deepEqual(p.rows.filter(r => r.type === 'ITEM').map(r => [r.description, r.price, r.quantity]), [['betonovani obrubniku', '250', '23'], ['predelani trubek', '2500', '']])
})
test('10-column sheet with a materials block: material + work rows become lump sums at the sheet total', () => {
  const data = [['Kategorie', 'Druh práce', 'Materiály', null, null, null, 'Cena', 'Mn.', 'Jednotky měření', 'Cena'], [null, null, 'Mn.', null, 'Cena za jednotku', null, null, null, null, null], [null, null, null, null, null, null, null, null, null, 12000], ['prace', 'obbuchani zdi', null, null, 4000, 4000, 4500, null, null, 8500], ['prace', 'vertani diry', null, null, null, null, 350, 10, 'hod.', 3500]]
  const l = detectLayout(data); assert.equal(l.price, 6); assert.equal(l.material, 5); assert.equal(l.total, 9)
  const p = previewSheet([sheet('k', data)], 'k')
  const items = p.rows.filter(r => r.type === 'ITEM')
  assert.equal(p.estimate, '12000')
  assert.deepEqual(items.map(r => [r.price, r.quantity, r.unit]), [['8500', '', ''], ['350', '10', 'hod.']])
  assert.ok(items[0].issues.includes('materialUnknown'))
})
test('the exact old templates are untouched and non-estimate sheets stay unsupported', () => {
  const six = [['Kategorie', 'Druh práce', 'Cena za jednotku', 'Mn.', 'Jednotky měření', 'Cena'], [null, null, null, null, null, 100], ['p', 'x', 50, 2, 'ks', 100]]
  assert.equal(previewSheet([sheet('a', six)], 'a').kind, 'legacy')
  assert.equal(previewSheet([sheet('b', [['Jméno', 'Hodiny'], ['Petr', 8]])], 'b').kind, 'unsupported')
})

test('URL import only contacts Google, follows allowed redirects and detects private files', async () => {
  assert.equal(sourceUrl('sheet', '../etc'), null)
  assert.equal(sourceUrl('sheet', '109gRsfRVu6hzdgd9XW7Ub4jok'), 'https://docs.google.com/spreadsheets/d/109gRsfRVu6hzdgd9XW7Ub4jok/export?format=xlsx')
  assert.ok(allowedHost('https://doc-0s-1c-sheets.googleusercontent.com/x')); assert.ok(!allowedHost('https://evil.com/'))
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])
  const calls = []
  const ok = await fetchGoogleFile('sheet', '109gRsfRVu6hzdgd9XW7Ub4jok', async url => { calls.push(url); return calls.length === 1 ? new Response(null, { status: 307, headers: { location: 'https://doc-0s-1c-sheets.googleusercontent.com/export/x' } }) : new Response(zip) })
  assert.equal(ok.ok, true); assert.equal(calls.length, 2)
  const login = await fetchGoogleFile('sheet', '109gRsfRVu6hzdgd9XW7Ub4jok', async () => new Response(null, { status: 302, headers: { location: 'https://accounts.google.com/ServiceLogin' } }))
  assert.deepEqual(login, { ok: false, status: 403, code: 'not_public' })
  const offsite = await fetchGoogleFile('drive', '109gRsfRVu6hzdgd9XW7Ub4jok', async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } }))
  assert.equal(offsite.ok, false)
  const html = await fetchGoogleFile('drive', '109gRsfRVu6hzdgd9XW7Ub4jok', async () => new Response('<html>sign in</html>'))
  assert.deepEqual(html, { ok: false, status: 403, code: 'not_public' })
  const big = await fetchGoogleFile('drive', '109gRsfRVu6hzdgd9XW7Ub4jok', async () => new Response('x', { headers: { 'content-length': String(11 * 1024 * 1024) } }))
  assert.equal(big.code, 'too_large')
  const r = await handle(new Request('https://x', { method: 'POST', body: JSON.stringify({ kind: 'other', id: 'a' }) }))
  assert.equal(r.status, 400)
})
