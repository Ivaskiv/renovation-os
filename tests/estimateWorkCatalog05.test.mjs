import { test } from 'node:test'
import { systemWorkCatalog as workCatalog } from './fixtures/system-work-catalog.mjs'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { searchWorkCatalog, selectWorkItem, newWorkRow, rowTotal } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
  const { WorkName } = await server.ssrLoadModule('/src/features/estimates/components/EstimateWorkspace.tsx')
  const { calculatorCopy } = await server.ssrLoadModule('/src/features/estimates/utils/copy.ts')
  test('unknown metadata differs from known empty, without changing provenance', () => {
    assert.equal(workCatalog.length, 8)
    assert.ok(workCatalog.every(item => item.context === undefined))
    assert.equal(workCatalog.filter(item => item.unit === undefined).length, 1)
    assert.deepEqual(workCatalog.map(item => item.source), ['byt Cakovice · B6/E6', 'byt Cakovice · B8/E8', 'byt Cakovice · B22/E22', 'byt Cakovice · B23/E23', 'byt Cakovice · B24/E24', 'byt Cakovice · B25/E25', 'fasada Cakovice · B23/E23', 'byt Cakovice · B10/E10'])
    assert.equal(new Set(workCatalog.map(item => item.id)).size, 8)
  })
  test('matching metadata never collapses different source records', () => {
    const shared = searchWorkCatalog('štuk', workCatalog)[0]
    const items = [
      { id: 'a', description: shared.description, unit: shared.unit, source: 'source A' },
      { id: 'b', description: shared.description, unit: shared.unit, source: 'source B' },
      { id: 'c', description: shared.description, unit: shared.unit, context: '', source: 'known empty' },
      { id: 'd', description: shared.description, unit: shared.unit, context: '', source: 'known duplicate' },
      { id: 'e', description: shared.description, context: '', source: 'unknown unit A' },
      { id: 'f', description: shared.description, context: '', source: 'unknown unit B' },
    ]
    assert.deepEqual(searchWorkCatalog('ŠTUK', [shared, ...items]).map(item => item.source), [shared.source, 'source A', 'source B', 'known empty', 'known duplicate', 'unknown unit A', 'unknown unit B'])
    const html = renderToStaticMarkup(createElement(WorkName, { row: newWorkRow(1), index: 0, c: calculatorCopy.cz, update() {}, select() {}, items: [shared, ...items] }))
    for (const source of ['source A', 'source B', 'known empty', 'unknown unit A', 'unknown unit B']) assert.ok(html.includes(source))
  })
  test('selection retains user fields and source sections and adapts an unknown unit to the editor', () => {
    const missing = searchWorkCatalog('malovani bytu', workCatalog)[0]
    assert.equal(missing.unit, undefined)
    const rows = [
      { ...newWorkRow(1), stableId: 'one', description: 'old', unit: 'custom', quantity: '2', rate: '7.50', source: { sheet: 'Items', row: 2, type: 'ITEM', category: 'Wall', total: '15', groupKey: 'A' } },
      { ...newWorkRow(2), stableId: 'two', description: 'other', unit: 'm', quantity: '1', rate: '3', source: { sheet: 'Items', row: 3, type: 'ITEM', category: 'Wall', total: '3', groupKey: 'B' } },
    ]
    const before = structuredClone(rows), selected = selectWorkItem(rows, 1, missing)
    assert.deepEqual(selected[0], { ...rows[0], catalogItemId: missing.id, description: missing.description })
    assert.deepEqual(selected[1], rows[1]); assert.deepEqual(rows, before)
    assert.equal(rowTotal(selected[0], 'work'), rowTotal(rows[0], 'work'))
    assert.equal(selectWorkItem([{ ...rows[0], unit: '' }], 1, missing)[0].unit, '')
    assert.equal(newWorkRow(3, missing).unit, '')
  })
} finally { await server.close() }
