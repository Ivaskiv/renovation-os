import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('source identities form separate groups without exposing subtotal as work', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { EstimateSheet, groupEstimateRows } = await server.ssrLoadModule('/src/features/estimates/components/EstimateSheet.tsx')
    const item = (id, key) => ({ id, description: `Work ${id}`, quantity: '1', rate: '10', unit: 'm', purchaser: '', source: { sheet: 'S', row: id, type: 'ITEM', category: 'Walls', total: '', groupKey: key } })
    const subtotal = (id, key) => ({ ...item(id, key), kind: 'subtotal', description: key, source: { ...item(id, key).source, type: 'SUBTOTAL', total: '999' } })
    const rows = [item(1, 'a'), item(2, 'a'), subtotal(3, 'a'), item(4, 'b'), subtotal(5, 'b')]
    assert.deepEqual(groupEstimateRows(rows).filter(group => group.items.length).map(group => group.items.map(item => item.row.id)), [[1, 2], [4]])
    const html = renderToStaticMarkup(createElement(EstimateSheet, { rows, language: 'ua', renderWork: row => createElement('span', null, row.description), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }))
    assert.equal((html.match(/class="estimate-group-heading"/g) ?? []).length, 2)
    assert.equal((html.match(/class="estimate-category-cell"/g) ?? []).length, 2)
    assert.match(html, /Work 1/); assert.match(html, /Work 2/); assert.match(html, /Work 4/)
    assert.doesNotMatch(html, />999</)
    assert.match(html, /30,00 Kč/)
    const reviewRows = [{ ...item(6, ''), source: undefined }, item(7, '')]
    const reviewHtml = renderToStaticMarkup(createElement(EstimateSheet, { rows: reviewRows, language: 'ua', renderWork: row => createElement('span', null, row.description), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }))
    assert.equal((reviewHtml.match(/class="estimate-group-review"/g) ?? []).length, 1)
  } finally { await server.close() }
})
