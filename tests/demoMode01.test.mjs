import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const m = await server.ssrLoadModule('/src/app/demoMode.ts')
const inv = await server.ssrLoadModule('/src/domain/invoiceList.ts')
const rep = await server.ssrLoadModule('/src/domain/reports.ts')
const gr = await server.ssrLoadModule('/src/domain/growth.ts')
test.after(() => server.close())

test('real mode keeps only real names, ДЕМО mode only ДЕМО names', () => {
  assert.equal(m.inMode('Kralupy 2', false), true); assert.equal(m.inMode('ДЕМО · Ігор Ткач', false), false)
  assert.equal(m.inMode('ДЕМО · Ігор Ткач', true), true); assert.equal(m.inMode('Kralupy 2', true), false)
  assert.equal(m.getDemoMode(), false); m.setDemoMode(true); assert.equal(m.getDemoMode(), true); m.setDemoMode(false)
})

test('in ДЕМО mode the ДЕМО numbers are counted (and only they)', () => {
  const L = [{ projectName: 'Kralupy', amountCents: 100, status: 'paid', dueOn: '2026-12-01' }, { projectName: 'ДЕМО · X', amountCents: 900, status: 'paid', dueOn: '2026-12-01' }]
  assert.equal(inv.invoiceListTotals(L, '2026-12-28').paidCents, 100)
  assert.equal(inv.invoiceListTotals(L, '2026-12-28', true).paidCents, 900)
  const P = [{ id: 'a', name: 'Kralupy', customer: '', contractCents: 1000, ownCostsCents: 0, workStatus: 'x' }, { id: 'd', name: 'ДЕМО · X', customer: '', contractCents: 5000, ownCostsCents: 0, workStatus: 'x' }]
  assert.deepEqual(rep.buildReport(P, [], [], new Map(), 'all').rows.map(r => r.id), ['a'])
  assert.deepEqual(rep.buildReport(P, [], [], new Map(), 'all', [], true).rows.map(r => r.id), ['d'])
  const O = [{ id: 'd', name: 'ДЕМО · X', customer: 'Y', contact: '', workStatus: 'finished', estimateStatus: 'approved', sentAt: null, rows: [], accepted: false }]
  assert.equal(gr.reviewCandidates(O).length, 0); assert.equal(gr.reviewCandidates(O, true).length, 1)
})

test('every list reads through the mode; switching rebuilds the workspace', () => {
  const read = f => readFileSync(f, 'utf8')
  for (const f of ['src/features/projects/ProjectsPanel.tsx', 'src/features/crew/CrewSchedule.tsx', 'src/features/crew/PayrollMonth.tsx', 'src/features/finance/CustomerBilling.tsx', 'src/features/invoices/InvoicesWorkspace.tsx', 'src/features/handover/handoverApi.ts'])
    assert.match(read(f), /inMode\(/, f)
  assert.match(read('src/app/Dashboard.tsx'), /key=\{demoMode \? 'demo' : 'real'\}/)
  assert.match(read('src/app/Dashboard.tsx'), /demo-banner/)
})
