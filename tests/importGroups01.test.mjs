import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const x = await server.ssrLoadModule('/src/xlsxPreview.ts')
const e = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
const a = await server.ssrLoadModule('/src/domain/objectScreenAdapter.ts')
const o = await server.ssrLoadModule('/src/domain/objectScreen.ts')
test.after(() => server.close())

/* The owner's sheet shape: empty A cells inside a category, a junk "l" unit on lump sums, a described row without a price. */
const data = [
  ['Kategorie', 'Druh práce', 'Cena za jednotku', 'Mn.', 'Jednotky měření', 'Cena', null, null],
  [null, null, null, null, null, 72000],
  [' Práce ', null, null, null, null, 26000],
  [' Práce ', 'Bourací práce', 16000, null, null, 16000],
  [null, 'Zásyp kamenivem', 10000, null, null, 10000],
  ['Prace', null, null, null, null, 8000],
  ['Prace', 'Zapravení spojů', 2000, null, 'l', 2000],
  ['Prace', 'Založení příček z Itongu', null, null, 'l', null],
  ['Prace', 'Tepelná izolace', 6000, null, 'l', 6000],
  ['Prace na vic', null, null, null, null, 38000],
  ['Prace na vic', 'Kopání pro kanalizaci', 30000, null, 'l', 30000],
  ['Prace na vic', 'Obklad', 400, 20, 'm2', 8000],
]

test('owner sheet: empty category stays in its group, lump sums lose the junk unit, priceless rows stay visible, total reconciles', () => {
  const preview = x.previewSheet([{ sheet: 'List1', data }], 'List1')
  assert.equal(preview.kind, 'legacy')
  assert.equal(preview.estimate, '72000')
  const itong = preview.rows.find(r => r.description.includes('Itongu'))
  assert.equal(itong.type, 'ITEM'); assert.ok(itong.issues.includes('missingValues'))
  assert.equal(preview.rows.find(r => r.description === 'Zapravení spojů').unit, '')
  assert.equal(preview.rows.find(r => r.description === 'Obklad').unit, 'm2')
  const payload = { rows: data.map((values, i) => ({ sheet: 'List1', row_number: i + 1, values })), preview }
  const model = a.toScreenModel(e.initialEstimate(payload, 'List1'), { id: 'p', name: 't', customer_name: null }, null)
  assert.deepEqual(model.state.groups.map(g => [g.name.trim(), g.rows.length]), [['Práce', 2], ['Prace', 3], ['Prace na vic', 2]])
  const T = o.estimateTotals(model.state.groups)
  assert.equal(T.total, 7200000)
  assert.deepEqual(T.incomplete.map(i => i.name), ['Založení příček z Itongu'])
})
