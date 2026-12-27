import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { objectScreenSource } from './helpers/objectScreenSource.mjs'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const c = await server.ssrLoadModule('/src/domain/estimateCosts.ts')
test.after(() => server.close())

const doc = () => ({ version: 1, contractPrice: '44500', rows: { work: [{ id: 1, stableId: 'a', description: 'Dlažba', quantity: '10', unit: 'm²', rate: '600', purchaser: '' }], labor: [], materials: [], transport: [], other: [] } })

test('owner costs may change after approval; prices, works and the contract price may not', () => {
  const a = doc()
  const costs = doc(); costs.rows.materials.push({ id: 2, description: 'Lepidlo', quantity: '', unit: '', rate: '880', purchaser: 'client' }); costs.rows.work[0].costs = { delivery: '500' }; costs.costForecast = { reserve: '1000' }
  assert.equal(c.onlyCostsChanged(a, costs), true)
  const price = doc(); price.contractPrice = '45000'; assert.equal(c.onlyCostsChanged(a, price), false)
  const qty = doc(); qty.rows.work[0].quantity = '12'; assert.equal(c.onlyCostsChanged(a, qty), false)
  const added = doc(); added.rows.work.push({ id: 3, description: 'Obklad', quantity: '5', unit: 'm²', rate: '600', purchaser: '' }); assert.equal(c.onlyCostsChanged(a, added), false)
  const normalized = doc(); normalized.rows.work[0].kind = 'item'; normalized.customColumns = []; assert.equal(c.onlyCostsChanged(a, normalized), true)
})

test('server keeps the same customer part and checks it; the screen saves costs through it and the invoice asks for company details in place', async () => {
  const sql = await readFile('supabase/migrations/20261227160000_save_project_costs.sql', 'utf8')
  for (const k of ["'description'", "'quantity'", "'unit'", "'rate'", "'category'", "'contractPrice'", "'taxMode'", 'customer_part_frozen', 'for update', "m.role = 'OWNER'"]) assert.ok(sql.includes(k), k)
  const screen = await objectScreenSource()
  assert.match(screen, /edit=\{editCosts\}/)
  assert.match(screen, /estimateLocked \? saveWorkingCosts : saveWorkingEstimate/)
  assert.match(screen, /«Мої витрати» змінюйте вільно/)
  assert.match(screen, /company_profile_incomplete'\)\) \{ setNeedCompany\(true\)/)
  assert.match(screen, /<CompanyProfileEditor [^>]*startEditing required=\{INVOICE_REQUIRED\}/)
})
