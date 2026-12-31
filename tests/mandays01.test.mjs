import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

/* MANDAYS-01: person-days are counted automatically and stay a yellow suggestion until the owner accepts or corrects them. */
const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const s = await server.ssrLoadModule('/src/domain/schedulePlanner.ts')
const w = await server.ssrLoadModule('/src/domain/workProfit.ts')
test.after(() => server.close())

const row = (description, quantity, unit, extra = {}) => ({ id: 1, description, quantity, unit, rate: '', purchaser: '', ...extra })
const doc = (work, labor = []) => ({ version: 1, source: null, contractPrice: '', rows: { work, labor, materials: [], transport: [], other: [] } })

test('no labour money → days come from work quantities and day norms', () => {
  const d = doc([row('Malba stěn', '300', 'm²'), row('Úklid', '', 'паушально')])
  const norm = w.suggestedNorm('Malba stěn', 'm²', false)
  assert.equal(s.normDays(d, {}), 300 / norm + w.suggestedNorm('Úklid', 'паушально', true))
  assert.equal(s.suggestDays(d, null, 0, {}).source, 'norms')
})
test("the company's own norm wins over the typical one", () => {
  const d = doc([row('Malba stěn', '300', 'm²')])
  assert.equal(s.normDays(d, { [w.normKey('Malba stěn', 'm²', false)]: 100 }), 3)
})
test('labour money with crew rates is used first; worked days are subtracted', () => {
  const d = doc([row('Malba stěn', '300', 'm²', { costs: { labor: '20000' } })])
  const sug = s.suggestDays(d, 25000, 2, {}) /* 2 000 000 cents ÷ (25 000 × 8) = 10 days − 2 */
  assert.deepEqual(sug, { days: 8, source: 'labor' })
})
test('sections, notes and empty rows add nothing; nothing at all → null (owner types)', () => {
  assert.equal(s.normDays(doc([row('Sekce', '', '', { kind: 'section' }), row('', '5', 'm²')]), {}), 0)
  assert.equal(s.suggestDays(doc([]), null, 0, {}), null)
})
test('yellow until accepted or corrected, then plain', () => {
  const sug = { days: 4, source: 'norms' }
  assert.equal(s.needState(null, false, sug).kind, 'suggested')
  assert.equal(s.needState(null, true, sug).kind, 'accepted')
  assert.deepEqual(s.needState(6, false, sug), { days: 6, kind: 'typed', source: null })
  assert.equal(s.needState(null, false, null).kind, 'missing')
})
test('planner screen: yellow class only for suggestions, accept buttons present', () => {
  const src = readFileSync('src/features/crew/SchedulePlanner.tsx', 'utf8')
  assert.match(src, /p\.state\.kind === 'suggested' \? ' pl-suggest'/)
  assert.match(src, /Прийняти всі пропозиції/)
  assert.match(src, /accept\(\[p\.id\]\)/)
})
