import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('manual categories stay distinct and material detail appears beneath its work', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { EstimateSheet } = await server.ssrLoadModule('/src/features/estimates/components/EstimateSheet.tsx')
    const rows = [
      { id: 1, category: 'Demolice', description: 'TEST demolition', quantity: '2', unit: 'h', rate: '300', purchaser: '', materialDetail: { waste: '', items: [{ name: 'TEST bags', quantity: '2', unit: 'ks', price: '20' }] } },
      { id: 2, category: 'Elektro', description: 'TEST electric', quantity: '3', unit: 'h', rate: '400', purchaser: '' },
    ]
    const html = renderToStaticMarkup(createElement(EstimateSheet, { rows, language: 'cz', renderWork: row => createElement('span', null, row.description), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRemove() {}, onRename() {} }))
    assert.equal((html.match(/class="estimate-group-heading"/g) ?? []).length, 2)
    assert.match(html, /TEST demolition[\s\S]*TEST bags[\s\S]*TEST electric/)
    assert.match(html, /1 800,00 Kč|1 800,00 Kč/)
    assert.match(html, /Cena rozpočtu: TEST demolition/)
  } finally { await server.close() }
})
