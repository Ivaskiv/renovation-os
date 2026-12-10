import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('DPH distinguishes absent and special modes and rounds to haler', async () => {
 const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
 try { const { estimateTax, emptyEstimate, normalizeWorkingEstimate, validWorkingEstimate, sectionSum } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
  assert.equal(estimateTax(10001n, 'STANDARD_12'), 1200n); assert.equal(estimateTax(10003n, 'STANDARD_21'), 2101n); assert.equal(estimateTax(50n, 'STANDARD_21'), 11n)
  for (const mode of [null, 'NON_PAYER', 'REVERSE_CHARGE']) assert.equal(estimateTax(10000n, mode), null)
  assert.equal(estimateTax(null, 'STANDARD_12'), null)
  const row = { id: 1, description: 'work', quantity: '2', unit: 'm²', rate: '100', purchaser: '', costs: { materials: '75' } }
  assert.equal(sectionSum([row], 'work'), 20000n)
  for (const mode of [null, 'STANDARD_12', 'STANDARD_21', 'NON_PAYER', 'REVERSE_CHARGE']) { const d = { ...emptyEstimate(), taxMode: mode, untouched: { value: 'keep' } }; assert.equal(validWorkingEstimate(d), true); assert.equal(normalizeWorkingEstimate(d).taxMode, mode); assert.deepEqual(normalizeWorkingEstimate(d).untouched, { value: 'keep' }) }
  assert.equal(validWorkingEstimate({ ...emptyEstimate(), taxMode: 'UNKNOWN' }), false)
 } finally { await server.close() }
})
