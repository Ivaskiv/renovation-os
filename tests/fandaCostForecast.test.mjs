import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const row = (description, quantity, rate, purchaser = '') => ({ id: 1, description, quantity, rate, purchaser, unit: '' })
const rows = { work: [{...row('work','1','100'),costs:{materials:'0',delivery:'0',labor:'0',other:'0'},materialPayer:'contractor'}], labor: [row('worker', '10', '150')], materials: [row('material', '2', '100', 'contractor'), row('client', '1', '999', 'client')], transport: [row('delivery', '', '50')], other: [row('other', '', '25')] }
const extras = { equipment: '30', subcontracting: '40', overhead: '60', reserve: '70', target: '20' }

test('forecast uses calculator costs once, adds named costs, and keeps incomplete data unknown', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { projectForecast, expectedProfit, margin, materialReviewKey } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
    const review = materialReviewKey(rows)
    assert.equal(projectForecast(rows, extras, review), 197500n)
    assert.equal(expectedProfit(300000n, projectForecast(rows, extras, review)), 102500n)
    assert.equal(margin(102500n, 300000n), '34,17 %')
    assert.equal(projectForecast(rows, { ...extras, reserve: '' }), null)
    assert.equal(projectForecast({ ...rows, labor: [] }, extras), null)
    assert.equal(projectForecast({ ...rows, labor: [row('worker', '', '150')] }, extras), null)
    assert.equal(projectForecast(rows, { ...extras, equipment: '-1' }), null)
    assert.equal(margin(0n, 0n), null)
  } finally { await server.close() }
})

