import { test } from 'node:test'
import { systemWorkCatalog } from './fixtures/system-work-catalog.mjs'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { searchWorkCatalog, selectWorkItem, rowTotal } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
  const { WorkName } = await server.ssrLoadModule('/src/features/estimates/components/EstimateWorkspace.tsx')
  const { calculatorCopy } = await server.ssrLoadModule('/src/features/estimates/utils/copy.ts')
  test('combined catalog distinguishes incomplete metadata and known context or units', () => {
    const shared = searchWorkCatalog('štuk', systemWorkCatalog)[0]
    const tenant = [
      { id: 'tenant-1', description: ' PERLINKA   A ŠTUK ', unit: 'm2', context: '', source: 'tenant:duplicate' },
      { id: 'tenant-walls', description: shared.description, unit: 'm²', context: 'walls', source: 'tenant:walls' },
      { id: 'tenant-pieces', description: shared.description, unit: 'ks', context: '', source: 'tenant:pieces' },
      { id: 'tenant-ua', description: 'Робота', unit: '', context: '', source: 'tenant:ua' },
    ]
    const matches = searchWorkCatalog('štuk', [shared, ...tenant])
    assert.deepEqual(matches.map(item => item.source), [shared.source, 'tenant:duplicate', 'tenant:walls', 'tenant:pieces'])
    assert.equal(new Set(matches.map(item => item.id)).size, matches.length)
    assert.equal(searchWorkCatalog('РОБОТА', tenant)[0], tenant[3])
    for (const language of ['ua', 'cz']) {
      const html = renderToStaticMarkup(createElement(WorkName, { row: { id: 1, description: '', quantity: '', unit: '', rate: '', purchaser: '' }, index: 0, c: calculatorCopy[language], update() {}, select() {}, items: [shared, ...tenant] }))
      assert.match(html, /Робота/); assert.match(html, /perlinka a štuk/)
      assert.match(html, /tenant:duplicate/)
    }
  })
  test('selection preserves row values, source sections, and other rows for both catalog sources', () => {
    const shared = searchWorkCatalog('štuk', systemWorkCatalog)[0]
    const tenant = { id: 'tenant-ua', description: 'Робота', unit: 'ks', context: 'walls', source: 'tenant:1' }
    const rows = [{ id: 1, stableId: 'one', kind: 'item', category: 'Wall', description: 'Old', quantity: '2', unit: 'custom', rate: '7.50', purchaser: '', source: { sheet: 'Items', row: 2, type: 'ITEM', category: 'Wall', total: '15', groupKey: 'A' } }, { id: 2, stableId: 'two', kind: 'item', category: 'Wall', description: 'Other', quantity: '1', unit: 'm', rate: '3', purchaser: '', source: { sheet: 'Items', row: 3, type: 'ITEM', category: 'Wall', total: '3', groupKey: 'B' } }]
    const before = structuredClone(rows)
    for (const item of [shared, tenant]) {
      const selected = selectWorkItem(rows, 1, item)
      assert.deepEqual(selected[0], { ...rows[0], catalogItemId: item.id, description: item.description })
      assert.deepEqual(selected[1], rows[1]); assert.equal(rowTotal(selected[0], 'work'), rowTotal(rows[0], 'work'))
      assert.equal(selectWorkItem([{ ...rows[0], unit: '' }], 1, item)[0].unit, item.unit)
    }
    assert.deepEqual(rows, before)
  })
} finally { await server.close() }
