import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { searchWorkCatalog } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
  test('normalized matching returns distinct candidates even with equal known metadata', () => {
    const candidates = [
      { description: ' ŠTUK  práce ', unit: 'm²', context: '', source: 'first' },
      { description: 'štuk práce', unit: 'm²', context: '', source: 'second' },
    ]
    assert.deepEqual(searchWorkCatalog('ŠTUK PRÁCE', candidates).map(item => item.source), ['first', 'second'])
  })
} finally { await server.close() }
