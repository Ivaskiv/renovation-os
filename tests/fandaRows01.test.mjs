import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { previewSheet } from '../src/xlsxPreview.ts'

const sheet = 'FANDA SVITINSKYJ'
const data = [
  ['Kategorie', 'Druh práce', 'Cena za jednotku', 'Mn.', 'Jednotky měření', 'Cena'],
  [null, null, null, null, null, 631636],
  ['práce', null, null, null, null, 467788],
  ['práce', 'fasada komplet prace plus cokol', 650, 285, 'm²', 185250],
  ['práce', 'zahazani šlicu', 14000, null, null, 14000],
  ['Section heading', null, null, null, null, null],
  [null, 'zahazani šlicu', 100, 2, 'ks', 200],
  ['Metadata', 'Source note', null, null, null, null],
]

test('source rows remain stored while the spreadsheet renders source and manual rows separately', async () => {
  const preview = previewSheet([{ sheet, data }], sheet)
  const payload = { preview, rows: data.map((values, index) => ({ sheet, row_number: index + 1, values })) }
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'rows-fixture', enforce: 'pre', transform(code, id) {
    if (!id.endsWith('/src/features/estimates/components/EstimateWorkspace.tsx')) return null
    return code.replace("useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('loading')", "useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('saved')")
      .replace('useState<Record<CostSection, DraftRow[]>>({ work: [], labor: [], materials: [], transport: [], other: [] })', `useState<Record<CostSection, DraftRow[]>>(globalThis.__fandaRows)`)
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialEstimate, normalizeWorkingEstimate, sectionSum } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
    const { Calculator } = await server.ssrLoadModule('/src/features/estimates/components/EstimateWorkspace.tsx')
    const document = normalizeWorkingEstimate(initialEstimate(payload, sheet))
    document.rows.work.push({ id: 100, stableId: 'manual-section', kind: 'section', description: 'Manual section', quantity: '', unit: '', rate: '', purchaser: '' })
    const before = structuredClone(document)
    globalThis.__fandaRows = document.rows
    const html = renderToStaticMarkup(createElement(Calculator, { language: 'ua', client: {}, tenantId: 't', projectId: 'p', projectName: 'Test', customerName: null, companyName: '', workspaceView: 'estimate' }))
    const list = html.split('<section class="estimate-work-list estimate-sheet"')[1].split('</section>')[0]
    assert.match(list, /FANDA SVITINSKYJ/)
    assert.match(list, /Manual section/)
    assert.equal((list.match(/value="zahazani šlicu"/g) ?? []).length, 2)
    assert.match(list, /fasada komplet prace plus cokol/)
    assert.match(list, /285/); assert.match(list, /m²/); assert.match(list, /650/); assert.match(list, /14000/)
    assert.deepEqual(document, before)
    assert.deepEqual(document.rows.work.slice(0, 4).map(row => [row.source.row, row.kind]), [[2, 'total'], [3, 'subtotal'], [4, 'item'], [5, 'item']])
    assert.equal(document.rows.work[3].quantity, '')
    assert.equal(sectionSum(document.rows.work, 'work'), null)
  } finally { delete globalThis.__fandaRows; await server.close() }
})
