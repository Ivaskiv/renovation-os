import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('estimate insights use current rows, retain review source and hide numeric categories', async () => {
  const row = (id, category, rate) => ({ id, stableId: `r${id}`, kind: 'item', description: `Work ${id}`, quantity: '2', unit: 'm', rate, purchaser: '', source: { sheet: 'S', row: id, type: 'ITEM', category, total: '' } })
  const rows = { work: [row(4, '42', '10'), row(5, 'Walls', '5'), row(6, 'Walls', '')], labor: [], materials: [], transport: [], other: [] }
  const document = { version: 1, contractPrice: '', rows, source: { preview: { rows: [{ number: 4, issues: ['missingValues'] }] } } }
  const before = structuredClone(document)
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'fanda-ui-test', enforce: 'pre', transform(code, id) {
    if (!id.endsWith('/src/features/estimates/components/EstimateWorkspace.tsx')) return null
    return code.replace("useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('loading')", "useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('saved')")
      .replace('useState<WorkingEstimate>(() => emptyEstimate())', 'useState<WorkingEstimate>(() => globalThis.__fandaUiDocument)')
      .replace('useState<Record<CostSection, DraftRow[]>>({ work: [], labor: [], materials: [], transport: [], other: [] })', 'useState<Record<CostSection, DraftRow[]>>(globalThis.__fandaUiDocument.rows)')
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    globalThis.__fandaUiDocument = document
    const { Calculator } = await server.ssrLoadModule('/src/features/estimates/components/EstimateWorkspace.tsx')
    for (const language of ['ua', 'cz']) {
      const html = renderToStaticMarkup(createElement(Calculator, { language, client: {}, tenantId: 't', projectId: 'p', projectName: 'Test', customerName: null, companyName: '', workspaceView: 'estimate' }))
      const insights = html.split('<div class="fanda-insights">')[1].split('<div class="estimate-workspace">')[0]
      assert.match(insights, /Work 4/); assert.doesNotMatch(insights, /42 ·/)
      assert.match(insights, /Walls · 2/); assert.match(insights, language === 'ua' ? /Без категорії/ : /Bez kategorie/)
      assert.match(insights, language === 'ua' ? /Немає даних/ : /Bez údajů|Žádné údaje|Není/)
    }
    assert.deepEqual(document, before)
  } finally { delete globalThis.__fandaUiDocument; await server.close() }
})
