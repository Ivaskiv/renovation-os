/* Travel compensation (cestovní náhrady, zákoník práce §§ 152–190): meal allowance (stravné) per day of a work trip and
   the use of the worker's own vehicle. Tax- and insurance-free for the worker, a full cost for the firm — within the
   statutory rates. The owner chooses the policy (checkboxes); the statutory rates themselves are read-only.
   Source for 2027: vyhláška č. 301/2026 Sb. (MPSV, 22. 12. 2026). */

import type { PayKind } from './payroll'

export type Fuel = 'b95' | 'b98' | 'diesel' | 'electric'
export type TravelRates = {
  year: number
  stravne: readonly [number, number, number] // 5–12 h, 12–18 h, over 18 h (private sector minimum, § 163)
  stravneTaxFreeMax: readonly [number, number, number] // public-sector maximum (§ 176): up to it stravné stays tax-free (ZDP § 6 odst. 7 a)
  kmCar: number
  kmMoto: number
  fuel: Record<Fuel, number | null>        // Kč per litre / kWh; null = changed during the year, use the price from receipts
  mealCut: readonly [number, number, number] // share of stravné cut per free meal, by band
  source: string
}

export const TRAVEL_RATES: readonly TravelRates[] = [
  { year: 2026, stravne: [155, 236, 370], stravneTaxFreeMax: [185, 284, 442], kmCar: 5.9, kmMoto: 1.6, fuel: { b95: 41.8, b98: 39, diesel: null, electric: 7.2 },
    mealCut: [0.7, 0.35, 0.25], source: 'vyhláška č. 573/2025 Sb. (ve znění 78/2026 a 175/2026 Sb.)' },
  { year: 2027, stravne: [162, 245, 385], stravneTaxFreeMax: [192, 296, 460], kmCar: 6, kmMoto: 1.6, fuel: { b95: 39.7, b98: 43.3, diesel: 44.9, electric: 6.5 },
    mealCut: [0.7, 0.35, 0.25], source: 'vyhláška č. 301/2026 Sb.' },
]

export function travelRatesFor(year: number): { rates: TravelRates; stale: boolean } {
  const exact = TRAVEL_RATES.find((r) => r.year === year)
  if (exact) return { rates: exact, stale: false }
  const sorted = [...TRAVEL_RATES].sort((a, b) => a.year - b.year)
  return { rates: year < sorted[0].year ? sorted[0] : sorted[sorted.length - 1], stale: true }
}

/* The owner's choices. Defaults are the cautious ones: nothing is paid until the owner turns it on. */
export type TravelPolicy = {
  stravne: boolean                 // pay meal allowance on site days
  placeOfWork: 'office' | 'site'   // agreed place of work: office → site days are work trips; site → they are not
  dppTravelAgreed: boolean         // DPP/DPČ get travel compensation only if the agreement says so (§ 155)
  travelMinutes: number            // travel time added to work hours for the trip length (both ways)
  vehicle: 'none' | 'company' | 'own_car' | 'own_moto'
  consumption: number              // l or kWh per 100 km (from the vehicle's technical papers)
  fuel: Fuel
  stravneLevel: 'min' | 'max'      // statutory minimum, or the tax-free maximum (more for the worker, still tax-free)
  kmPerDay: number                 // own vehicle: km a day there and back, when the day has no own figure
  fuelPrice: number                // Kč per unit from receipts; 0 = the decree's average price
}
export const DEFAULT_TRAVEL_POLICY: TravelPolicy = { stravne: false, placeOfWork: 'office', dppTravelAgreed: false, travelMinutes: 60,
  vehicle: 'none', consumption: 7, fuel: 'diesel', stravneLevel: 'min', kmPerDay: 0, fuelPrice: 0 }

export type TripDay = { hours: number; km?: number; freeMeals?: number }
export type TravelBlock = 'fuel_price_needed' | 'not_employee' | 'dpp_not_agreed' | 'site_is_workplace' | 'too_short' | 'off'
export type TravelDay = { stravne: number; vehicle: number; blocked: TravelBlock | null; band: 0 | 1 | 2 | null }

/* Trip length band: over 5 h → 0, over 12 h → 1, over 18 h → 2. */
export function band(hours: number): 0 | 1 | 2 | null {
  if (hours > 18) return 2
  if (hours > 12) return 1
  if (hours >= 5) return 0
  return null
}

const kc = (x: number) => Math.round(x * 100) / 100

export function travelDay(kind: PayKind | null, day: TripDay, policy: TravelPolicy, rates: TravelRates): TravelDay {
  const none = (blocked: TravelBlock): TravelDay => ({ stravne: 0, vehicle: 0, blocked, band: null })
  if (kind !== 'hpp' && kind !== 'dpp') return none('not_employee')
  if (kind === 'dpp' && !policy.dppTravelAgreed) return none('dpp_not_agreed')
  if (policy.placeOfWork === 'site') return none('site_is_workplace')
  const length = day.hours + Math.max(0, policy.travelMinutes) / 60
  const b = band(length)
  const km = Math.max(0, day.km ?? policy.kmPerDay)
  const price = policy.fuelPrice > 0 ? policy.fuelPrice : rates.fuel[policy.fuel]
  const own = policy.vehicle === 'own_car' || policy.vehicle === 'own_moto'
  const fuelMissing = own && km > 0 && price === null
  const perKm = (policy.vehicle === 'own_car' ? rates.kmCar : rates.kmMoto) + (policy.consumption / 100) * (price ?? 0)
  const vehicle = own && !fuelMissing ? kc(km * perKm) : 0
  const day0 = travelStravne(day, policy, rates, b, vehicle)
  return fuelMissing ? { ...day0, blocked: 'fuel_price_needed' } : day0
}

function travelStravne(day: TripDay, policy: TravelPolicy, rates: TravelRates, b: 0 | 1 | 2 | null, vehicle: number): TravelDay {
  if (!policy.stravne) return { stravne: 0, vehicle, blocked: vehicle ? null : 'off', band: b }
  if (b === null) return { stravne: 0, vehicle, blocked: vehicle ? null : 'too_short', band: null }
  const amount = policy.stravneLevel === 'max' ? rates.stravneTaxFreeMax[b] : rates.stravne[b]
  const cut = Math.min(1, Math.max(0, day.freeMeals ?? 0) * rates.mealCut[b])
  return { stravne: kc(amount * (1 - cut)), vehicle, blocked: null, band: b }
}

/* A month of trips. Everything here stays within the statutory limits, so it is tax- and insurance-free. */
export function travelMonth(kind: PayKind | null, days: readonly TripDay[], policy: TravelPolicy, year: number) {
  const { rates, stale } = travelRatesFor(year)
  const out = days.map((d) => travelDay(kind, d, policy, rates))
  const stravne = kc(out.reduce((s, d) => s + d.stravne, 0))
  const vehicle = kc(out.reduce((s, d) => s + d.vehicle, 0))
  return { days: out, stravne, vehicle, total: kc(stravne + vehicle), stale, source: rates.source,
    blocked: out.find((d) => d.blocked && d.blocked !== 'off' && d.blocked !== 'too_short')?.blocked ?? null }
}

export const TRAVEL_BLOCK_LABEL: Record<TravelBlock, [string, string]> = {
  fuel_price_needed: ['Середню ціну цього пального змінювали протягом року — впишіть ціну з чеків.', 'Cena paliva se v roce měnila — zadejte cenu z dokladů.'],
  not_employee: ['Відрядження платять лише працівникам за договором (HPP, DPP). OSVČ включає витрати у свою ціну.', 'Cestovní náhrady jen pro zaměstnance (HPP, DPP). OSVČ má náklady v ceně.'],
  dpp_not_agreed: ['Для DPP впишіть відрядження в угоду (§ 155) і поставте галочку.', 'U DPP sjednejte cestovní náhrady v dohodě (§ 155).'],
  site_is_workplace: ['Місце роботи в договорі — об’єкт, тому поїздка туди не відрядження.', 'Místo výkonu práce je stavba — nejde o pracovní cestu.'],
  too_short: ['Поїздка коротша за 5 год — стравне не належить.', 'Cesta kratší než 5 h — stravné nenáleží.'],
  off: ['Стравне вимкнено в налаштуваннях.', 'Stravné je vypnuté.'],
}

export function parseTravelPolicy(raw: unknown): TravelPolicy {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const d = DEFAULT_TRAVEL_POLICY
  const num = (v: unknown, min: number, max: number, def: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : def
  return { stravne: typeof o.stravne === 'boolean' ? o.stravne : d.stravne, placeOfWork: o.placeOfWork === 'site' ? 'site' : 'office',
    dppTravelAgreed: o.dppTravelAgreed === true, travelMinutes: num(o.travelMinutes, 0, 600, d.travelMinutes),
    vehicle: o.vehicle === 'company' || o.vehicle === 'own_car' || o.vehicle === 'own_moto' ? o.vehicle : 'none',
    consumption: num(o.consumption, 0, 60, d.consumption), fuel: o.fuel === 'b95' || o.fuel === 'b98' || o.fuel === 'electric' ? o.fuel : 'diesel',
    stravneLevel: o.stravneLevel === 'max' ? 'max' : 'min', kmPerDay: num(o.kmPerDay, 0, 2000, d.kmPerDay), fuelPrice: num(o.fuelPrice, 0, 200, 0) }
}
