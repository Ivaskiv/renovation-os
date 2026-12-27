import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
const t = await server.ssrLoadModule('/src/domain/travel.ts')
const a = await server.ssrLoadModule('/src/domain/engagementAdvisor.ts')
test.after(() => server.close())

const on = { ...t.DEFAULT_TRAVEL_POLICY, stravne: true }
const r27 = t.travelRatesFor(2027).rates

test('stravné 2027: bands with travel time, tax-free maximum, free meals cut', () => {
  assert.equal(t.travelDay('hpp', { hours: 8 }, on, r27).stravne, 162)
  assert.equal(t.travelDay('hpp', { hours: 8 }, { ...on, stravneLevel: 'max' }, r27).stravne, 192)
  assert.equal(t.travelDay('hpp', { hours: 11.5 }, on, r27).stravne, 245)
  assert.equal(t.travelDay('hpp', { hours: 17.5 }, { ...on, stravneLevel: 'max' }, r27).stravne, 460)
  assert.equal(t.travelDay('hpp', { hours: 8, freeMeals: 1 }, on, r27).stravne, 48.6)
  assert.equal(t.travelDay('hpp', { hours: 8, freeMeals: 2 }, on, r27).stravne, 0)
})

test('who gets travel compensation: employees only, DPP only if agreed, not when the site is the workplace', () => {
  assert.equal(t.travelDay('osvc', { hours: 8 }, on, r27).blocked, 'not_employee')
  assert.equal(t.travelDay('fuska', { hours: 8 }, on, r27).blocked, 'not_employee')
  assert.equal(t.travelDay('dpp', { hours: 8 }, on, r27).blocked, 'dpp_not_agreed')
  assert.equal(t.travelDay('dpp', { hours: 8 }, { ...on, dppTravelAgreed: true }, r27).stravne, 162)
  assert.equal(t.travelDay('hpp', { hours: 8 }, { ...on, placeOfWork: 'site' }, r27).blocked, 'site_is_workplace')
  assert.equal(t.travelDay('hpp', { hours: 3 }, on, r27).blocked, 'too_short')
  assert.equal(t.travelDay('hpp', { hours: 8 }, t.DEFAULT_TRAVEL_POLICY, r27).stravne, 0)
})

test('own vehicle: basic rate + consumption × fuel price; month total and source', () => {
  const car = { ...on, vehicle: 'own_car', consumption: 7, fuel: 'diesel' }
  assert.equal(t.travelDay('hpp', { hours: 8, km: 40 }, car, r27).vehicle, 365.72)
  const m = t.travelMonth('hpp', [{ hours: 8, km: 40 }, { hours: 8, km: 40 }, { hours: 2 }], car, 2027)
  assert.equal(m.stravne, 324); assert.equal(m.vehicle, 731.44); assert.equal(m.total, 1055.44)
  assert.equal(m.source, 'vyhláška č. 301/2026 Sb.'); assert.equal(m.stale, false)
  assert.equal(t.travelMonth('hpp', [], on, 2029).stale, true)
})

const facts = (over = {}) => ({ ...a.DEFAULT_FACTS, ...over, osvc: { ...a.DEFAULT_FACTS.osvc, ...(over.osvc ?? {}) } })
const pick = (opts, kind) => opts.find(o => o.kind === kind)

test('12 000 Kč a month: DPP wins, HPP costs the firm 16 056 Kč, fuška and dependent OSVČ are blocked', () => {
  const opts = a.compareEngagements({ year: 2027, hours: 80, rate_cents: 15000, facts: facts() })
  assert.equal(pick(opts, 'dpp').workerNet, 12000); assert.equal(pick(opts, 'dpp').firmCost, 12000)
  assert.equal(pick(opts, 'dpp').risk, 'warn'); assert.ok(pick(opts, 'dpp').reasons.includes('self_health'))
  assert.equal(pick(opts, 'hpp').workerNet, 10608); assert.equal(pick(opts, 'hpp').firmCost, 16056)
  assert.equal(pick(opts, 'osvc').risk, 'block'); assert.equal(pick(opts, 'fuska').risk, 'block')
  assert.equal(a.recommend(opts).kind, 'dpp')
})

test('no other health insurance reduces the DPP net; 300 h a year blocks DPP', () => {
  const noIns = a.compareEngagements({ year: 2027, hours: 80, rate_cents: 15000, facts: facts({ otherHealthInsurance: 'no' }) })
  assert.equal(pick(noIns, 'dpp').workerNet, 12000 - 3362)
  const full = a.compareEngagements({ year: 2027, hours: 80, rate_cents: 15000, facts: facts({ dppHoursThisYear: 250 }) })
  assert.equal(pick(full, 'dpp').risk, 'block')
  assert.equal(a.recommend(full).kind, 'hpp')
})

test('independent OSVČ is legal; švarcsystém test counts the independence signs', () => {
  assert.equal(a.svarcRisk(a.DEFAULT_FACTS.osvc).level, 'high')
  const indep = { ownTools: true, otherClients: true, pricedPerJob: true, canSubstitute: true, ownSchedule: false, pausalBand: 1 }
  assert.equal(a.svarcRisk(indep).level, 'low')
  const opts = a.compareEngagements({ year: 2027, hours: 160, rate_cents: 40000, facts: facts({ osvc: indep }) })
  assert.equal(pick(opts, 'osvc').risk, 'ok'); assert.equal(pick(opts, 'osvc').workerNet, 64000 - 9662)
  assert.equal(a.recommend(opts).kind, 'osvc')
})

test('own tools allowance goes to the worker tax-free; every reason has UA and CZ text', () => {
  const opts = a.compareEngagements({ year: 2027, hours: 80, rate_cents: 15000, facts: facts({ otherHealthInsurance: 'yes' }), equipment: { tools: 'worker', clothing: 'worker', ownToolsAllowance: 500 } })
  assert.equal(pick(opts, 'dpp').workerNet, 12500); assert.equal(pick(opts, 'dpp').firmCost, 12500); assert.equal(pick(opts, 'dpp').risk, 'ok')
  for (const k of Object.keys(a.REASON_LABEL)) assert.equal(a.REASON_LABEL[k].length, 2)
  for (const k of Object.keys(t.TRAVEL_BLOCK_LABEL)) assert.equal(t.TRAVEL_BLOCK_LABEL[k].length, 2)
})

test('2026 rates for December 2026, diesel 2026 needs the price from receipts', () => {
  const r26 = t.travelRatesFor(2026).rates
  assert.equal(t.travelDay('hpp', { hours: 8 }, on, r26).stravne, 155)
  assert.equal(t.travelDay('hpp', { hours: 8 }, { ...on, stravneLevel: 'max' }, r26).stravne, 185)
  const car = { ...on, vehicle: 'own_car', consumption: 7, fuel: 'diesel', kmPerDay: 40 }
  assert.equal(t.travelDay('hpp', { hours: 8 }, car, r26).blocked, 'fuel_price_needed')
  assert.equal(t.travelDay('hpp', { hours: 8 }, car, r26).stravne, 155)
  assert.equal(t.travelDay('hpp', { hours: 8 }, { ...car, fuelPrice: 40 }, r26).vehicle, 348)
  assert.equal(t.parseTravelPolicy({ stravne: 'yes', vehicle: 'jet', fuelPrice: -3, kmPerDay: 50 }).stravne, false)
  assert.equal(t.parseTravelPolicy({ vehicle: 'jet' }).vehicle, 'none')
  assert.equal(t.parseTravelPolicy({ kmPerDay: 50 }).kmPerDay, 50)
})

test('stored facts are sanitised', () => {
  const f = a.parseFacts({ otherHealthInsurance: 'maybe', dppHoursThisYear: -5, osvc: { ownTools: 'yes', pausalBand: 7 } })
  assert.equal(f.otherHealthInsurance, 'unknown'); assert.equal(f.dppHoursThisYear, 0); assert.equal(f.osvc.ownTools, false); assert.equal(f.osvc.pausalBand, 0)
  assert.deepEqual(a.parseEquipment({ tools: 'worker', ownToolsAllowance: 99999 }), { tools: 'worker', clothing: 'company', ownToolsAllowance: 0 })
})
