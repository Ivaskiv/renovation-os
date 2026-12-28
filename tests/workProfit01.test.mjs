import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const p = await server.ssrLoadModule('/src/domain/workProfit.ts')
test.after(() => server.close())
const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`)
const SDK = { id: 'r1', group: 'Стіни', name: 'Монтаж гіпсокартону', qty: '120', unit: 'м²', price: '300' }

test('the owner example: 300 Kč/m², 120 m², 250 Kč/h, 16 m² a day → 60 h, 15 000 Kč, 21 000 Kč left (175 Kč/m²)', () => {
  const w = { rateKc: 250, costPerHour: 250, speed: 1 }
  const r = p.rowProfit(SDK, 16, w)
  assert.equal(r.revenue, 36000)
  close(r.hours, 60); close(r.pay, 15000); close(r.cost, 15000); close(r.left, 21000); close(r.leftPerUnit, 175)
  assert.equal(r.status, 'ok')
  close(r.minNorm, 250 * 8 / 300)          /* 6,7 m²/day: slower than that = loss */
  close(r.maxRate, 300 * 16 / 8)           /* 600 Kč/h: higher rate = loss */
})

test('HPP costs the company +33,8 % (employer social 24,8 % + health 9 %); OSVČ, DPP, fuška cost the rate', () => {
  close(p.employerFactor('hpp', 2027), 1.338)
  for (const k of ['osvc', 'dpp', 'fuska', 'unset']) assert.equal(p.employerFactor(k, 2027), 1)
  const hpp = p.rowProfit(SDK, 16, { rateKc: 250, costPerHour: 250 * 1.338, speed: 1 })
  close(hpp.cost, 20070); close(hpp.left, 15930); close(hpp.maxRate, 600 / 1.338)
})

test('faster worker needs fewer hours; slow one can turn a work into a loss and gets a hint', () => {
  close(p.rowProfit(SDK, 16, { rateKc: 250, costPerHour: 250, speed: 1.25 }).hours, 48)
  const slow = p.rowProfit({ ...SDK, price: '120' }, 6, { rateKc: 250, costPerHour: 250, speed: 0.8 })
  assert.equal(slow.status, 'loss')
  assert.ok(slow.left < 0)
  const thin = p.rowProfit({ ...SDK, price: '150' }, 16, { rateKc: 250, costPerHour: 250, speed: 1 })
  assert.equal(thin.status, 'ok')
  assert.equal(p.rowProfit({ ...SDK, price: '138' }, 16, { rateKc: 250, costPerHour: 250, speed: 1 }).status, 'thin')
})

test('lump-sum work: norm = days for the whole work; empty values are not zero', () => {
  const lump = p.rowProfit({ id: 'r2', group: '', name: 'Úklid', qty: '', unit: '', price: '5000' }, 1.5, { rateKc: 200, costPerHour: 200, speed: 1 })
  assert.equal(lump.lump, true); close(lump.hours, 12); close(lump.left, 2600); assert.equal(lump.minNorm, null)
  assert.equal(p.rowProfit(SDK, null, { rateKc: 250, costPerHour: 250, speed: 1 }).status, 'no_norm')
  assert.equal(p.rowProfit(SDK, 16, { rateKc: null, costPerHour: null, speed: 1 }).status, 'no_rate')
  assert.equal(p.rowProfit({ ...SDK, price: '' }, 16, { rateKc: 250, costPerHour: 250, speed: 1 }).status, 'skip')
})

test('crew average and object summary: VAT is shown apart, labour is not counted twice, unknown work = no total', () => {
  const avg = p.crewAverage([{ id: 'a', name: 'A', rateKc: 200, speed: 1, kind: 'osvc' }, { id: 'b', name: 'B', rateKc: 300, speed: 1.2, kind: 'hpp' }, { id: 'c', name: 'C', rateKc: null, speed: 1, kind: 'unset' }], 2027)
  close(avg.rateKc, 250); close(avg.costPerHour, (200 + 300 * 1.338) / 2); close(avg.speed, 3.2 / 3); assert.equal(avg.size, 3)
  const w = { rateKc: 250, costPerHour: 250, speed: 1 }
  const rows = [p.rowProfit(SDK, 16, w), p.rowProfit({ ...SDK, id: 'r3', name: 'Obklad', qty: '20', price: '900' }, 8, w)]
  const s = p.profitSummary(rows, 60000, 14400, 'STANDARD_21')
  close(s.labor, 15000 + 20 / 8 * 8 * 250); close(s.vat, 12600); close(s.invoiceTotal, 72600)
  close(s.left, 60000 - 20000 - 14400); assert.equal(s.missing, 0)
  const partial = p.profitSummary([...rows, p.rowProfit({ ...SDK, id: 'r4' }, null, w)], 60000, 0, 'NON_PAYER')
  assert.equal(partial.left, null); assert.equal(partial.missing, 1); assert.equal(partial.vat, 0)
})

test('norm key is shared across objects; typical norm is only a hint', () => {
  assert.equal(p.normKey('  Монтаж   ГІПСОКАРТОНУ ', 'М²', false), 'монтаж гіпсокартону|м²')
  assert.equal(p.normKey('Úklid', '', true), 'úklid|lump')
  assert.equal(p.typicalNorm('Montáž sádrokartonu', 'm²'), 16)
  assert.equal(p.typicalNorm('Щось інше', 'м²'), null)
})
