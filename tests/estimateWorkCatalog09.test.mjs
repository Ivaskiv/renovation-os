import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { emptyEstimate, selectWorkItem, normalizeWorkingEstimate, validWorkingEstimate, searchWorkCatalog, rowTotal } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
  const { saveWorkingEstimate, readWorkingEstimate } = await server.ssrLoadModule('/src/features/estimates/services/estimate.ts')
  test('exact selected ID survives save and reload, leaving historical values intact', async () => {
    const item = { id: '73fa64ec-e421-44df-9931-6d084edc83a6', description: 'work', unit: 'm²' }
    const legacy = { id: 1, description: 'old', unit: 'custom', quantity: '2', rate: '5', purchaser: '', source: { sheet: 'Items', row: 2, type: 'ITEM', category: 'Original', total: '10', groupKey: 'original' } }
    const document = emptyEstimate(); document.rows.work = [legacy]
    assert.equal(validWorkingEstimate(document), true)
    const selected = selectWorkItem(document.rows.work, 1, item)
    assert.deepEqual(selected[0], { ...legacy, description: 'work', catalogItemId: item.id })
    assert.equal(rowTotal(selected[0], 'work'), rowTotal(legacy, 'work'))
    assert.equal(legacy.catalogItemId, undefined)
    document.rows.work = selected
    let saved
    const client = { rpc: async (_name, args) => { saved = structuredClone(args.p_document); return { data: [{ revision: 1 }], error: null } }, from: name => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: name === 'projects' ? { estimate_version: 1 } : name === 'project_working_estimates' ? { document: saved, revision: 1 } : null, error: null }) }) }) }) }) }
    await saveWorkingEstimate(client, 'tenant', 'project', 0, document, 1)
    const reloaded = await readWorkingEstimate(client, 'tenant', 'project')
    assert.equal(reloaded.document.rows.work[0].catalogItemId, item.id)
    for (const key of ['unit', 'quantity', 'rate', 'source']) assert.deepEqual(reloaded.document.rows.work[0][key], legacy[key])
    assert.equal(normalizeWorkingEstimate({ ...emptyEstimate(), rows: { ...emptyEstimate().rows, work: [legacy] } }).rows.work[0].catalogItemId, undefined)
    assert.deepEqual(searchWorkCatalog('work', [item, { ...item, id: '8c2d8a22-3c8d-4f7a-b1b0-6ad07f875ac8' }]).map(x => x.id), [item.id, '8c2d8a22-3c8d-4f7a-b1b0-6ad07f875ac8'])
  })
} finally { await server.close() }
