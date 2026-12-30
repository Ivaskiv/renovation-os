/* "Скільки лишається" (PROFIT-01): for every work of the estimate — what the customer pays, how many hours it takes
   at the crew's speed, what the worker gets, what it costs the company (with employer insurance for HPP) and what is left.
   Norm = how much an ordinary worker (speed 1, 8 h) makes in a day; for a lump-sum work = days for the whole work.
   Pure: numbers in, numbers out. Money in Kč (not cents) to keep the table readable; rounding only for display. */
import type { PayKind } from './payroll'
import { ratesFor } from './payroll'

export type ProfitWorker = { id: string; name: string; rateKc: number | null; speed: number; kind: PayKind }
export type ProfitRowInput = { id: string; group: string; name: string; qty: string; unit: string; price: string }
export type RowStatus = 'ok' | 'thin' | 'loss' | 'no_norm' | 'no_rate' | 'skip'
export type RowProfit = {
  id: string; group: string; name: string; unit: string; qty: number; lump: boolean; revenue: number; norm: number | null
  hours: number | null; pay: number | null; cost: number | null; left: number | null; leftPct: number | null; leftPerUnit: number | null
  minNorm: number | null; maxRate: number | null; status: RowStatus
}
export const DAY_HOURS = 8
export const THIN_PCT = 15

const n = (v: unknown) => { const x = Number(String(v ?? '').replace(/\s|\u00a0/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0 }

/* One key per kind of work, shared by all objects of the company: "Монтаж гіпсокартону|м²". */
export function normKey(name: string, unit: string, lump: boolean): string {
  const clean = name.toLowerCase().replace(/[’`ʼ]/g, "'").replace(/\s+/g, ' ').trim().slice(0, 160)
  return clean + '|' + (lump ? 'lump' : unit.trim().toLowerCase())
}

/* What one paid hour costs the company: HPP adds employer social + health insurance; DPP under the monthly limit,
   OSVČ, fuška and "not set" cost exactly the rate (DPP above the limit is flagged by the payroll, not here). */
export function employerFactor(kind: PayKind, year: number): number {
  if (kind !== 'hpp') return 1
  const { rates } = ratesFor(year)
  return 1 + rates.employer.social + rates.employer.health
}

/* The crew of the object as one "average" worker: average speed, average cost of an hour. */
export function crewAverage(workers: readonly ProfitWorker[], year: number): { rateKc: number | null; costPerHour: number | null; speed: number; size: number } {
  const paid = workers.filter(w => w.rateKc && w.rateKc > 0)
  const speed = workers.length ? workers.reduce((s, w) => s + (w.speed > 0 ? w.speed : 1), 0) / workers.length : 1
  if (!paid.length) return { rateKc: null, costPerHour: null, speed, size: workers.length }
  const rate = paid.reduce((s, w) => s + (w.rateKc ?? 0), 0) / paid.length
  const cost = paid.reduce((s, w) => s + (w.rateKc ?? 0) * employerFactor(w.kind, year), 0) / paid.length
  return { rateKc: rate, costPerHour: cost, speed, size: workers.length }
}

export function rowProfit(r: ProfitRowInput, norm: number | null | undefined, who: { rateKc: number | null; costPerHour: number | null; speed: number }): RowProfit {
  const qty = n(r.qty), price = n(r.price)
  const lump = r.unit === 'паушально' || String(r.qty).trim() === ''
  const revenue = lump ? price : price * qty
  const base = { id: r.id, group: r.group, name: r.name, unit: r.unit, qty, lump, revenue, norm: norm && norm > 0 ? norm : null,
    hours: null, pay: null, cost: null, left: null, leftPct: null, leftPerUnit: null, minNorm: null, maxRate: null }
  if (!(revenue > 0) || (!lump && !(qty > 0))) return { ...base, status: 'skip' }
  if (!base.norm) return { ...base, status: 'no_norm' }
  const speed = who.speed > 0 ? who.speed : 1
  const hours = lump ? base.norm * DAY_HOURS / speed : qty / (base.norm * speed) * DAY_HOURS
  if (!who.rateKc || !who.costPerHour) return { ...base, hours, status: 'no_rate' }
  const pay = hours * who.rateKc, cost = hours * who.costPerHour, left = revenue - cost
  const factor = who.costPerHour / who.rateKc
  /* Break-even: the slowest norm and the highest hourly rate at which this work still does not lose money. */
  const minNorm = lump ? null : who.costPerHour * DAY_HOURS / (price * speed)
  const maxRate = (lump ? revenue / hours : price * base.norm * speed / DAY_HOURS) / factor
  const leftPct = left / revenue * 100
  return { ...base, hours, pay, cost, left, leftPct, leftPerUnit: lump ? null : left / qty, minNorm, maxRate,
    status: left < 0 ? 'loss' : leftPct < THIN_PCT ? 'thin' : 'ok' }
}

export type VatMode = 'STANDARD_12' | 'STANDARD_21' | 'NON_PAYER' | 'REVERSE_CHARGE' | null | undefined
export const vatRate = (mode: VatMode) => mode === 'STANDARD_12' ? 0.12 : mode === 'STANDARD_21' ? 0.21 : 0

export type ProfitSummary = {
  price: number; rowsRevenue: number; vatRate: number; vat: number; invoiceTotal: number
  pay: number; labor: number; other: number; left: number | null; leftPct: number | null
  counted: number; missing: number; missingRevenue: number; loss: number
}
/* Object totals: price = contract price (without VAT); other = known costs from «Мої витрати» except the labour section
   (labour is computed here from speed and rates, so it is not counted twice). left = null while some work has no norm/rate. */
export function profitSummary(rows: readonly RowProfit[], price: number, otherCosts: number, mode: VatMode): ProfitSummary {
  const live = rows.filter(r => r.status !== 'skip')
  const done = live.filter(r => r.cost !== null), missing = live.filter(r => r.cost === null)
  const pay = done.reduce((s, r) => s + (r.pay ?? 0), 0), labor = done.reduce((s, r) => s + (r.cost ?? 0), 0)
  const rowsRevenue = live.reduce((s, r) => s + r.revenue, 0)
  const p = price > 0 ? price : rowsRevenue
  const rate = vatRate(mode), vat = p * rate
  const left = missing.length ? null : p - labor - otherCosts
  return { price: p, rowsRevenue, vatRate: rate, vat, invoiceTotal: p + vat, pay, labor, other: otherCosts, left, leftPct: left === null || !(p > 0) ? null : left / p * 100,
    counted: done.length, missing: missing.length, missingRevenue: missing.reduce((s, r) => s + r.revenue, 0), loss: done.filter(r => r.status === 'loss').length }
}

/* Typical day norms, shown only as a hint in the empty field (never counted until the owner types a number). */
/* Typical day norms of an ordinary worker (speed 1, 8 h), UA and CZ names. Used until the owner types the company's own
   norm. Kinds: m = m² or running metre, m3 = m³, ks = pieces, '' = lump-sum work (days for the whole work). First match wins. */
const TYPICAL: [RegExp, string, number][] = [
  [/zámkov|zamkov|бруківк|брусчат|бруковк|dlažb.*zámk|pokládk.*dlažb/i, 'm', 15], [/obrub|бордюр|поребрик/i, 'm', 20],
  [/podsyp|štěrk|sterk|щебін|щебен|підсип|піщан/i, 'm', 40], [/geotext|геотекст/i, 'm', 200],
  [/výkop|vykop|викоп|копанн|земн/i, 'm3', 3], [/betonáž|betonaz|бетонув|заливк.*бетон|бетон/i, 'm3', 2.5], [/beton|бетон/i, 'm', 12],
  [/zatepl|утепл|termoizol|теплоізол/i, 'm', 6], [/lešen|риштуван|леса/i, 'm', 60], [/hydroizol|гідроізол|izolac/i, 'm', 20],
  [/zdění|zdeni|мурув|кладк/i, 'm', 6], [/omítk|omitk/i, 'm', 20],
  [/sádrokarton|sadrokarton|гіпсокартон|гипсокартон|sdk/i, 'm', 16], [/obklad|плитк.*стін|облицюв/i, 'm', 8], [/dlažb|підлог.*плит|плитк.*підлог/i, 'm', 10],
  [/tapet|шпалер/i, 'm', 25], [/malov|фарбув|малюв|покраск|nátěr|natěr/i, 'm', 80], [/štuk|stěrk|шпакл|штукатур/i, 'm', 25], [/penetr|ґрунтув|грунтув/i, 'm', 150],
  [/demont|bour|демонт|знос/i, 'm', 20], [/vinyl|lamin|ламін|вініл|parket|паркет/i, 'm', 30], [/lišt|plint|плінтус/i, 'm', 40],
  [/silikon|силікон|spárov|затирк/i, 'm', 60], [/kabel|кабел|провод/i, 'm', 60], [/potrub|trubk|труб/i, 'm', 25],
  [/zásuv|zasuv|vypína|vypina|розетк|вимикач/i, 'ks', 12], [/svítid|světl|світильн|люстр/i, 'ks', 8],
  [/dveř|двер/i, 'ks', 2], [/okn|вікн/i, 'ks', 2], [/wc|záchod|унітаз|umyvadl|умивальн|sprch|душ|ван[нa]|baterie|змішувач/i, 'ks', 3],
  [/úklid|uklid|прибиранн|прибрат/i, '', 1], [/odvoz|suť|sut|вивіз|сміт/i, '', 0.5],
]
export function typicalNorm(name: string, unit: string): number | null {
  const u = unit.toLowerCase()
  const kind = /м³|m3|м3|m³/.test(u) ? 'm3' : /м²|m2|м2|m²|м\.п|bm|m\.b|п\.м|пог|^\s*(m|м|mb)\.?\s*$/.test(u) ? 'm' : /шт|ks|ks\.|kus/.test(u) ? 'ks' : ''
  const hit = TYPICAL.find(([re, k]) => re.test(name) && k === kind)
  return hit ? hit[2] : null
}

/* VALUES-01: the owner should not have to know norms or rates to see a result. When the work is not in the list above,
   a norm by the kind of unit is suggested; when the crew has no rates, a typical Czech hourly rate. Both stay marked
   «пропозиція» (yellow) until the owner types his own number or accepts them. */
export const SUGGESTED_RATE_KC = 250
export function fallbackNorm(unit: string, lump: boolean): number {
  if (lump) return 1
  const u = unit.toLowerCase()
  if (/м³|m3|м3|m³/.test(u)) return 3
  if (/год|hod|^\s*h\.?\s*$/.test(u)) return 8
  if (/шт|ks|kus/.test(u)) return 5
  if (/кг|kg|^\s*t\.?\s*$|тон/.test(u)) return 300
  return 15
}
export function suggestedNorm(name: string, unit: string, lump: boolean): number {
  return typicalNorm(name, unit) ?? fallbackNorm(unit, lump)
}
