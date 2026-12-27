/* Payroll preview (P11): one source for Czech pay calculations of the crew.
   It is a PRELIMINARY calculation for the owner and the accountant (účetní): the app files nothing
   (JMHZ, taxes) and pays nothing. Rates live in RATES by year, so a new year is a new row, not new code.
   All money is whole Kč (integers); hours × rate is rounded to whole Kč first. */

import type { Engagement } from './crew'

export type PayKind = Engagement | 'hpp' | 'unset'
export type YearRates = {
  year: number
  avgWage: number          // průměrná mzda for the year
  minWage: number          // minimální mzda (monthly, full time)
  minHourly: number | null // minimální hodinová mzda; null = not confirmed yet, check skipped
  dppInsuredFrom: number   // DPP: insurance from this monthly sum (per person, per employer)
  employee: { social: number; health: number }
  employer: { social: number; health: number }
  taxLow: number
  taxHigh: number          // on the monthly part above 3 × avgWage (36 × avgWage a year)
  taxpayerCredit: number   // sleva na poplatníka, monthly
}

/* Sources: ČSSZ / MPSV figures for 2026 and 2027 (avg wage 48 967 → 51 663 Kč, DPP limit 12 000 → 12 500 Kč,
   min wage 22 400 → 24 900 Kč); insurance and tax rates unchanged in 2027. */
export const RATES: readonly YearRates[] = [
  { year: 2026, avgWage: 48967, minWage: 22400, minHourly: 134.4, dppInsuredFrom: 12000,
    employee: { social: 0.071, health: 0.045 }, employer: { social: 0.248, health: 0.09 },
    taxLow: 0.15, taxHigh: 0.23, taxpayerCredit: 2570 },
  { year: 2027, avgWage: 51663, minWage: 24900, minHourly: null, dppInsuredFrom: 12500,
    employee: { social: 0.071, health: 0.045 }, employer: { social: 0.248, health: 0.09 },
    taxLow: 0.15, taxHigh: 0.23, taxpayerCredit: 2570 },
]

/* Rates for a year; a later year than known uses the latest row and says so (stale). */
export function ratesFor(year: number): { rates: YearRates; stale: boolean } {
  const exact = RATES.find((r) => r.year === year)
  if (exact) return { rates: exact, stale: false }
  const known = [...RATES].sort((a, b) => a.year - b.year)
  if (year < known[0].year) return { rates: known[0], stale: true }
  return { rates: known[known.length - 1], stale: true }
}

export type WorkItem = { hours: number; rate_cents: number; project_id?: string | null }
export type PayWarning = 'stale_rates' | 'below_min_hourly' | 'below_min_wage' | 'dpp_near_limit' | 'dpp_over_limit'
  | 'fuska_unregistered' | 'form_unset' | 'osvc_invoice' | 'no_rate' | 'high_tax_band'
export type PayResult = {
  kind: PayKind
  gross: number
  employee: { social: number; health: number; tax: number; withholding: boolean }
  employer: { social: number; health: number }
  net: number | null        // null: nothing is paid out by payroll (OSVČ invoices, fuška must be registered)
  employerCost: number
  byProject: Record<string, number>
  warnings: PayWarning[]
  dppLeft: number | null    // DPP: how much more this month stays without insurance
}

export const ceilKc = (x: number) => Math.ceil(Math.round(x * 1e6) / 1e6)
const kc = (cents: number) => Math.round(cents / 100)

/* Gross of a month: each item rounded to whole Kč, split by project for the object's profit. */
export function grossOf(items: readonly WorkItem[]): { gross: number; byProject: Record<string, number>; noRate: boolean } {
  const byProject: Record<string, number> = {}
  let gross = 0
  let noRate = false
  for (const it of items) {
    if (!(it.hours > 0)) continue
    if (!(it.rate_cents > 0)) { noRate = true; continue }
    const amount = kc(it.hours * it.rate_cents)
    gross += amount
    const key = it.project_id ?? ''
    byProject[key] = (byProject[key] ?? 0) + amount
  }
  return { gross, byProject, noRate }
}

/* Insurance: social rounded up per side; health as 13.5 % total rounded up, the employee pays a third of it. */
export function insurance(base: number, r: YearRates) {
  const social = ceilKc(base * r.employee.social)
  const employerSocial = ceilKc(base * r.employer.social)
  const healthTotal = ceilKc(base * (r.employee.health + r.employer.health))
  const health = ceilKc(healthTotal / 3)
  return { employee: { social, health }, employer: { social: employerSocial, health: healthTotal - health } }
}

/* Monthly tax advance (záloha): base rounded up to 100 Kč (whole Kč up to 100), 23 % above 3 × avg wage,
   credit only with a signed declaration (prohlášení). Withholding tax (srážková) for small DPP without it: 15 %, rounded down. */
export function monthlyTax(gross: number, r: YearRates, declaration: boolean): number {
  const base = gross > 100 ? Math.ceil(gross / 100) * 100 : Math.ceil(gross)
  const cap = 3 * r.avgWage
  const tax = ceilKc(Math.min(base, cap) * r.taxLow + Math.max(0, base - cap) * r.taxHigh)
  return Math.max(0, tax - (declaration ? r.taxpayerCredit : 0))
}
export const withholdingTax = (gross: number, r: YearRates) => Math.floor(Math.floor(gross) * r.taxLow)

export type PayInput = { year: number; kind: PayKind | null; items: readonly WorkItem[]; declaration: boolean }

export function payMonth(input: PayInput): PayResult {
  const { rates: r, stale } = ratesFor(input.year)
  const { gross, byProject, noRate } = grossOf(input.items)
  const kind: PayKind = input.kind ?? 'unset'
  const warnings: PayWarning[] = []
  if (stale) warnings.push('stale_rates')
  if (noRate) warnings.push('no_rate')
  const hours = input.items.reduce((s, it) => s + (it.hours > 0 ? it.hours : 0), 0)
  if ((kind === 'dpp' || kind === 'hpp') && r.minHourly !== null
    && input.items.some((it) => it.hours > 0 && it.rate_cents > 0 && it.rate_cents < r.minHourly! * 100)) warnings.push('below_min_hourly')
  const zero = { social: 0, health: 0 }
  const base: PayResult = { kind, gross, employee: { ...zero, tax: 0, withholding: false }, employer: { ...zero },
    net: null, employerCost: gross, byProject, warnings, dppLeft: null }

  if (kind === 'osvc') { warnings.push('osvc_invoice'); return base }
  if (kind === 'fuska') { warnings.push('fuska_unregistered'); return base }
  /* No form chosen yet: show the gross, never guess the deductions. */
  if (kind === 'unset') { warnings.push('form_unset'); return base }

  if (kind === 'dpp' && gross < r.dppInsuredFrom) {
    const left = r.dppInsuredFrom - 1 - gross
    if (left <= r.dppInsuredFrom * 0.1) warnings.push('dpp_near_limit')
    const tax = input.declaration ? monthlyTax(gross, r, true) : withholdingTax(gross, r)
    return { ...base, employee: { ...zero, tax, withholding: !input.declaration }, net: gross - tax, dppLeft: left }
  }
  if (kind === 'dpp') warnings.push('dpp_over_limit')
  if (kind === 'hpp' && gross < r.minWage && hours >= 160) warnings.push('below_min_wage')
  if (gross > 3 * r.avgWage) warnings.push('high_tax_band')

  const ins = insurance(gross, r)
  const tax = monthlyTax(gross, r, input.declaration)
  return { ...base, employee: { ...ins.employee, tax, withholding: false }, employer: ins.employer,
    net: gross - ins.employee.social - ins.employee.health - tax,
    employerCost: gross + ins.employer.social + ins.employer.health, dppLeft: kind === 'dpp' ? 0 : null }
}

/* What the same work would cost as DPP vs. as an employee: shown instead of paying a fuška off the books. */
export function compareForms(year: number, items: readonly WorkItem[]) {
  return (['dpp', 'hpp'] as const).map((kind) => payMonth({ year, kind, items, declaration: true }))
}

export const PAY_WARNING_LABEL: Record<PayWarning, [string, string]> = {
  stale_rates: ['Ставки на цей рік ще не внесені — розрахунок за останніми відомими', 'Sazby pro tento rok chybí — počítáno podle posledních známých'],
  below_min_hourly: ['Ставка нижча за мінімальну погодинну зарплату', 'Sazba je pod minimální hodinovou mzdou'],
  below_min_wage: ['Місяць нижче мінімальної зарплати', 'Měsíc je pod minimální mzdou'],
  dpp_near_limit: ['DPP близько до ліміту без страхування', 'DPP se blíží limitu bez pojištění'],
  dpp_over_limit: ['DPP вище ліміту — повне страхування', 'DPP nad limitem — plné pojištění'],
  form_unset: ['Оберіть форму роботи — тоді порахуємо, скільки на руки', 'Zvolte formu práce — pak spočítáme čistou mzdu'],
  fuska_unregistered: ['Фушка без договору — оформіть DPP або OSVČ', 'Fuška bez smlouvy — uzavřete DPP nebo OSVČ'],
  osvc_invoice: ['OSVČ виставляє вам рахунок сам — утримань немає', 'OSVČ vám fakturuje sám — bez srážek'],
  no_rate: ['Немає ставки — частину годин не пораховано', 'Chybí sazba — část hodin nezapočtena'],
  high_tax_band: ['Частина доходу за ставкою 23 %', 'Část příjmu v sazbě 23 %'],
}
