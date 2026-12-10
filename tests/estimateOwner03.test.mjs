import test from 'node:test'
import assert from 'node:assert/strict'
import { populateTestRows, exampleSheetRows, originalId, testGroups } from '../src/features/estimates/fixtures/testEstimateOwner03.ts'
import { sectionSum, rowTotal } from '../src/features/estimates/utils/estimate.ts'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('test population preserves edits, groups the original, and adds eleven rows once', () => {
  const original = { id: 1, stableId: originalId, kind: 'item', description: 'uklid stavby edited', quantity: '44', unit: 'hod.', rate: '300', purchaser: '', category: 'Úklid', costs: { other: '9' } }
  let id = 2
  const rows = populateTestRows([original], () => id++)
  assert.equal(rows.length, 12)
  assert.deepEqual(rows.at(-1), original)
  const shown = exampleSheetRows(rows)
  assert.deepEqual(testGroups.map(group => shown.filter(row => (row.testGroup ?? row.category) === group).length), [4, 4, 4])
  assert.deepEqual(testGroups.map(group => sectionSum(shown.filter(row => (row.testGroup ?? row.category) === group), 'work')), [3470000n, 4307500n, 8433000n])
  assert.equal(sectionSum(rows, 'work'), 16210500n)
  assert.equal(35000000n - sectionSum(rows, 'work'), 18789500n)
  assert.equal(populateTestRows(rows, () => id++), rows)
  const edited = rows.map(row => row.stableId === 'test-owner-03:demolition' ? { ...row, quantity: '21' } : row)
  assert.equal(sectionSum(edited, 'work'), 16245500n)
  assert.equal(populateTestRows(edited, () => id++), edited)
  const regrouped = rows.map(row => row.stableId === originalId ? { ...row, testGroup: undefined, category: 'new user category' } : row)
  assert.equal(exampleSheetRows(regrouped).at(-1).category, 'new user category')
  assert.equal(populateTestRows(regrouped, () => id++), regrouped)
  assert.equal(populateTestRows([], () => id++), null)
})


test('real estimate sheet labels sample rows and calculates edits', async () => {
  const original = { id: 1, stableId: originalId, kind: 'item', description: 'uklid stavby', quantity: '44', unit: 'hod.', rate: '300', purchaser: '', category: 'Úklid' }
  let id = 2
  const rows = populateTestRows([original], () => id++)
  const changed = rows.map(row => row.stableId === 'test-owner-03:demolition' ? { ...row, quantity: '21', rate: '400' } : row)
  assert.equal(rowTotal(changed[0], 'work'), 840000n)
  assert.equal(sectionSum(changed.filter(row => row.category === testGroups[0]), 'work'), 3610000n)
  assert.equal(sectionSum(changed, 'work'), 16350500n)
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { EstimateSheet } = await server.ssrLoadModule('/src/features/estimates/components/EstimateSheet.tsx')
    const html = renderToStaticMarkup(createElement(EstimateSheet, { rows: exampleSheetRows(rows), language: 'ua', renderWork: row => createElement('span', null, row.description), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRemove() {}, onRename() {} }))
    assert.doesNotMatch(html, /Ілюстративні тестові дані|>TEST</)
    assert.equal((html.match(/class="estimate-group-heading"/g) ?? []).length, 3)
    assert.equal((html.match(/data-work-id=/g) ?? []).length, 12)
  } finally { await server.close() }
})
