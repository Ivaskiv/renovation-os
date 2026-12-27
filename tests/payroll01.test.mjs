import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
const m = await server.ssrLoadModule('/src/domain/payroll.ts')
test.after(() => server.close())

const month = (kc, project_id = 'a') => [{ hours: 1, rate_cents: kc * 100, project_id }]

test('employee 40 000 Kč in 2027 matches the published example', () => {
  const r = m.payMonth({ year: 2027, kind: 'hpp', items: month(40000), declaration: true })
  assert.deepEqual(r.employee, { social: 2840, health: 1800, tax: 3430, withholding: false })
  assert.deepEqual(r.employer, { social: 9920, health: 3600 })
  assert.equal(r.net, 31930)
  assert.equal(r.employerCost, 53520)
})

test('DPP 12 000 Kč: insured in 2026 (1 392 / 4 056 Kč), free of insurance in 2027', () => {
  const y26 = m.payMonth({ year: 2026, kind: 'dpp', items: month(12000), declaration: true })
  assert.equal(y26.employee.social + y26.employee.health, 1392)
  assert.equal(y26.employer.social + y26.employer.health, 4056)
  assert.ok(y26.warnings.includes('dpp_over_limit'))
  const y27 = m.payMonth({ year: 2027, kind: 'dpp', items: month(12000), declaration: false })
  assert.equal(y27.employee.social + y27.employee.health + y27.employer.social + y27.employer.health, 0)
  assert.equal(y27.employee.tax, 1800)
  assert.equal(y27.employee.withholding, true)
  assert.equal(y27.net, 10200)
  assert.equal(y27.dppLeft, 499)
  assert.ok(y27.warnings.includes('dpp_near_limit'))
  const decl = m.payMonth({ year: 2027, kind: 'dpp', items: month(12000), declaration: true })
  assert.equal(decl.employee.tax, 0)
  assert.equal(decl.net, 12000)
})

test('DPP limit is per person per month: two agreements add up', () => {
  const r = m.payMonth({ year: 2027, kind: 'dpp', items: [...month(7000, 'a'), ...month(6000, 'b')], declaration: true })
  assert.equal(r.gross, 13000)
  assert.ok(r.employee.social > 0)
  assert.deepEqual(r.byProject, { a: 7000, b: 6000 })
})

test('rounding: insurance up to whole Kč, tax base up to 100 Kč, 23 % above 3 × avg wage', () => {
  const r = m.payMonth({ year: 2027, kind: 'dpp', items: month(12500), declaration: false })
  assert.deepEqual(r.employee, { social: 888, health: 563, tax: 1875, withholding: false })
  assert.equal(r.employer.health, 1125)
  assert.equal(m.monthlyTax(40050, m.ratesFor(2027).rates, false), 6015)
  const high = m.payMonth({ year: 2027, kind: 'hpp', items: month(200000), declaration: true })
  assert.equal(high.employee.tax, 31031)
  assert.ok(high.warnings.includes('high_tax_band'))
})

test('OSVČ and fuška are not paid through payroll', () => {
  const o = m.payMonth({ year: 2027, kind: 'osvc', items: month(30000), declaration: true })
  assert.equal(o.net, null)
  assert.equal(o.employerCost, 30000)
  assert.ok(o.warnings.includes('osvc_invoice'))
  const u = m.payMonth({ year: 2027, kind: null, items: month(5000), declaration: false })
  assert.equal(u.kind, 'unset'); assert.equal(u.net, null); assert.ok(u.warnings.includes('form_unset')); assert.ok(!u.warnings.includes('fuska_unregistered'))
  const f = m.payMonth({ year: 2027, kind: 'fuska', items: month(5000), declaration: false })
  assert.equal(f.kind, 'fuska')
  assert.equal(f.net, null)
  assert.ok(f.warnings.includes('fuska_unregistered'))
  assert.deepEqual(m.compareForms(2027, month(5000)).map((x) => x.kind), ['dpp', 'hpp'])
})

test('hours × rate: rounded to Kč, missing rate flagged, unknown year marked stale', () => {
  const r = m.payMonth({ year: 2027, kind: 'dpp', items: [{ hours: 7.5, rate_cents: 25050, project_id: 'x' }, { hours: 3, rate_cents: 0 }], declaration: true })
  assert.equal(r.gross, 1879)
  assert.ok(r.warnings.includes('no_rate'))
  assert.equal(m.ratesFor(2030).stale, true)
  assert.ok(m.payMonth({ year: 2030, kind: 'hpp', items: month(30000), declaration: true }).warnings.includes('stale_rates'))
  assert.ok(m.payMonth({ year: 2026, kind: 'dpp', items: [{ hours: 10, rate_cents: 12000 }], declaration: true }).warnings.includes('below_min_hourly'))
  for (const w of Object.keys(m.PAY_WARNING_LABEL)) assert.equal(m.PAY_WARNING_LABEL[w].length, 2)
})
