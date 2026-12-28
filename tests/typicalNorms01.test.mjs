import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const p = await server.ssrLoadModule('/src/domain/workProfit.ts')
test.after(() => server.close())

test('paving works (brukivka) get typical norms in Czech and Ukrainian', () => {
  assert.equal(p.typicalNorm('Pokládka zámkové dlažby', 'm2'), 15)
  assert.equal(p.typicalNorm('Укладання бруківки', 'м²'), 15)
  assert.equal(p.typicalNorm('Osazení obrubníků do betonu', 'bm'), 20)
  assert.equal(p.typicalNorm('Ruční výkop', 'm3'), 3)
  assert.equal(p.typicalNorm('Štěrkový podsyp', 'm2'), 40)
})

test('lump-sum works get days; units are told apart', () => {
  assert.equal(p.typicalNorm('Úklid a příprava pro obrubníky', 'паушально'), 1)
  assert.equal(p.typicalNorm('Прибирання після ремонту', 'паушально'), 1)
  assert.equal(p.typicalNorm('Montáž zásuvek', 'ks'), 12)
  assert.equal(p.typicalNorm('Montáž sádrokartonu', 'm'), 16)
  assert.equal(p.typicalNorm('Montáž sádrokartonu', 'ks'), null, 'pieces of plasterboard are not m²')
  assert.equal(p.typicalNorm('Něco úplně jiného', 'm2'), null)
})

test('the first, more specific match wins', () => {
  assert.equal(p.typicalNorm('Betonáž základů', 'm3'), 2.5)
  assert.equal(p.typicalNorm('Dlažba v koupelně', 'm2'), 10)
})
