import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const p = await server.ssrLoadModule('/src/domain/portal.ts')
test.after(() => server.close())
const T = 'ab'.repeat(24)

test('link token comes only from #portal=<48 hex>', () => {
  assert.equal(p.tokenFromHash('#portal=' + T), T)
  assert.equal(p.tokenFromHash('#portal=' + T.toUpperCase()), T)
  for (const h of ['', '#finance', '#portal=xyz', '#portal=' + T + 'ff']) assert.equal(p.tokenFromHash(h), null)
  assert.equal(p.portalUrl('https://app.cz', '/', T), 'https://app.cz/#portal=' + T)
})

test('works: empty quantity = price for the whole work; grouped by category with totals; empty rows dropped', () => {
  const g = p.groupWorks([{ description: 'Obklad', quantity: '10', unit: 'm2', rate: '800', category: 'Koupelna' }, { description: 'Silikon', quantity: '', rate: '1500', category: 'Koupelna' },
    { description: 'Úklid', quantity: '1', rate: '2000', category: '' }, { description: '', quantity: '', rate: '' }])
  assert.deepEqual(g.map(x => [x.category, x.rows.length, x.total]), [['Koupelna', 2, 9500], ['', 1, 2000]])
})

test('invoice state, customer step, phone digits for links', () => {
  const inv = { status: 'issued', due_on: '2027-01-10' }
  assert.equal(p.invoiceState(inv, '2027-01-10'), 'open'); assert.equal(p.invoiceState(inv, '2027-01-11'), 'overdue'); assert.equal(p.invoiceState({ ...inv, status: 'paid' }, '2027-02-01'), 'paid')
  assert.equal(p.customerStep({ estimate_status: 'sent', work_status: 'not_started' }), 1)
  assert.equal(p.customerStep({ estimate_status: 'approved', work_status: 'in_progress' }), 3)
  assert.equal(p.customerStep({ estimate_status: 'approved', work_status: 'finished' }), 4)
  assert.equal(p.phoneDigits('777 123 456, jan@x.cz'), '420777123456')
  assert.equal(p.phoneDigits('00420 777 123 456'), '420777123456')
  assert.equal(p.phoneDigits('+380 67 123 45 67'), '380671234567')
  assert.equal(p.phoneDigits('jan@x.cz'), null)
})

test('share text: Czech for the customer, Ukrainian for the worker, both say how to log in', () => {
  assert.match(p.shareText('customer', 'Kralupy', 'U'), /poslední 4 číslice[\s\S]*\nU$/)
  assert.match(p.shareText('worker', 'Dima', 'U'), /останні 4 цифри/)
})

test('portal view v2 never sends the owner costs of work rows', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261228100000_portal_view_v2.sql', import.meta.url), 'utf8')
  assert.doesNotMatch(sql, /#> '\{rows,work\}', '\[\]'::jsonb\) else/)
  assert.match(sql, /'description', r->'description', 'quantity', r->'quantity', 'unit', r->'unit', 'rate', r->'rate', 'category', r->'category'/)
  assert.doesNotMatch(sql, /'costs'|r->'costs'|r \? 'costs'/)
})
