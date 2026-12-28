import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const t = await server.ssrLoadModule('/src/domain/platformTour.ts')
test.after(() => server.close())
const SIDEBAR = ['overview', 'projects', 'shifts', 'handover', 'finance', 'dna', 'invoices', 'growth', 'reports']

test('every sidebar section and every object stage is in the tour, in sidebar order', () => {
  const sections = t.TOUR.filter(s => 'section' in s.go).map(s => s.go.section)
  for (const s of SIDEBAR.filter(x => x !== 'projects')) assert.ok(sections.includes(s), s)
  assert.deepEqual([...new Set(t.TOUR.filter(s => 'demoObject' in s.go).map(s => s.go.demoObject))], [1, 2, 4])
  const order = sections.filter((s, i, a) => a.indexOf(s) === i && s !== 'overview')
  assert.deepEqual(order, SIDEBAR.filter(s => order.includes(s)))
})

test('each step speaks UA and CZ; the ДЕМО is created before the object is opened', () => {
  for (const s of t.TOUR) { assert.ok(s.say[0].length > 20 && s.say[1].length > 20, s.id); assert.ok(Array.isArray(s.at)) }
  const make = t.TOUR.findIndex(s => s.needsDemo), first = t.TOUR.findIndex(s => 'demoObject' in s.go)
  assert.ok(make >= 0 && make < first)
})

test('progress resumes, broken storage starts fresh', () => {
  assert.deepEqual(t.readProgress(JSON.stringify({ step: 5, done: false })), { step: 5, done: false })
  assert.deepEqual(t.readProgress('nonsense'), { step: 0, done: false })
  assert.deepEqual(t.readProgress(JSON.stringify({ step: 999 })), { step: 0, done: false })
  assert.equal(t.clampStep(-3), 0); assert.equal(t.clampStep(999), t.TOUR.length - 1)
})

test('selectors the tour points at exist in the screens', () => {
  const src = ['src/app/home/HomeOverview.tsx', 'src/app/home/DemoCard.tsx', 'src/features/objectScreen/EstimateCard.tsx', 'src/features/objectScreen/ProfitCard.tsx', 'src/features/objectScreen/LifecycleCards.tsx', 'src/features/objectScreen/ObjectScreen.tsx', 'src/features/invoices/InvoicesWorkspace.tsx', 'src/features/reports/ReportsWorkspace.tsx', 'src/features/dna/DnaDictionary.tsx', 'src/app/Dashboard.tsx'].map(f => readFileSync(f, 'utf8')).join('\n')
  for (const sel of ['home-kpis', 'home-list', 'sec-estimate', 'sec-profit', 'sec-portal', 'sec-invoices', 'inv-kpis', 'dna-heading', 'home-demo', 'sidebar-feedback']) assert.ok(src.includes(sel), sel)
})
