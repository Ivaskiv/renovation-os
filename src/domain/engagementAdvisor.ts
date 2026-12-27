/* Engagement advisor: for one person and the expected month, what each legal form means for the worker (net) and for the
   firm (cost), what is risky, and which form loses the least to levies. Built on payroll.ts (the only pay calculation).
   The owner answers the facts as checkboxes; the statutory rates stay read-only. */

import { payMonth, ratesFor, type PayKind, type PayResult } from './payroll'

export type Tri = 'yes' | 'no' | 'unknown'
export type WorkerFacts = {
  otherHealthInsurance: Tri   // insured elsewhere: main job, student, pensioner, state-insured, own OSVČ
  declarationHere: boolean    // will sign prohlášení poplatníka with us (not with another employer this month)
  dppHoursThisYear: number    // DPP hours already worked for us this year (limit 300 a year per employer)
  osvc: { ownTools: boolean; otherClients: boolean; pricedPerJob: boolean; canSubstitute: boolean; ownSchedule: boolean; pausalBand: 0 | 1 | 2 | 3 }
}
export const DEFAULT_FACTS: WorkerFacts = { otherHealthInsurance: 'unknown', declarationHere: true, dppHoursThisYear: 0,
  osvc: { ownTools: false, otherClients: false, pricedPerJob: false, canSubstitute: false, ownSchedule: false, pausalBand: 1 } }

/* Equipment: who provides it. OOPP (protective equipment) must be provided by the employer to employees (§ 104 ZP). */
export type Provided = 'company' | 'worker'
export type Equipment = { tools: Provided; clothing: Provided; ownToolsAllowance: number }
export const DEFAULT_EQUIPMENT: Equipment = { tools: 'company', clothing: 'company', ownToolsAllowance: 0 }

/* Monthly paušální daň 2027 (tax + social + health in one payment). Band 1: 9 662 Kč (one source says 9 661 — check the letter from the tax office). */
export const PAUSAL_2027: Record<1 | 2 | 3, number> = { 1: 9662, 2: 16745, 3: 27139 }
export const DPP_YEAR_HOURS = 300
export const MIN_HEALTH_SHARE = 0.135

export type Risk = 'ok' | 'warn' | 'block'
export type Reason = 'dpp_year_hours' | 'dpp_insured' | 'self_health' | 'svarc_high' | 'svarc_medium' | 'pausal_unknown'
  | 'oopp_company' | 'tools_allowance' | 'declaration_elsewhere' | 'fuska_illegal' | 'osvc_own_costs'
export type FormOption = { kind: PayKind; pay: PayResult | null; workerNet: number; firmCost: number; wedge: number; risk: Risk; reasons: Reason[] }

/* Independence test for OSVČ (§ 2 ZP, závislá práce): invoices a result, several clients, own tools, can hand work over,
   decides own hours. The more of these hold, the lower the švarcsystém risk; the facts count, not the contract. */
export function svarcRisk(o: WorkerFacts['osvc']): { level: 'low' | 'medium' | 'high'; missing: (keyof WorkerFacts['osvc'])[] } {
  const signs = ['pricedPerJob', 'otherClients', 'ownTools', 'canSubstitute', 'ownSchedule'] as const
  const missing = signs.filter((k) => !o[k])
  return { level: missing.length <= 1 ? 'low' : missing.length <= 3 ? 'medium' : 'high', missing }
}

export function compareEngagements(input: { year: number; hours: number; rate_cents: number; facts: WorkerFacts; equipment?: Equipment }): FormOption[] {
  const { year, hours, rate_cents, facts } = input
  const eq = input.equipment ?? DEFAULT_EQUIPMENT
  const { rates } = ratesFor(year)
  const items = [{ hours, rate_cents }]
  const allowance = eq.tools === 'worker' ? Math.max(0, Math.round(eq.ownToolsAllowance)) : 0
  const selfHealth = Math.ceil(rates.minWage * MIN_HEALTH_SHARE)
  const options: FormOption[] = []

  const dpp = payMonth({ year, kind: 'dpp', items, declaration: facts.declarationHere })
  const dppReasons: Reason[] = []
  let dppRisk: Risk = 'ok'
  let dppNet = (dpp.net ?? 0) + allowance
  if (facts.dppHoursThisYear + hours > DPP_YEAR_HOURS) { dppReasons.push('dpp_year_hours'); dppRisk = 'block' }
  if (dpp.employee.social > 0) dppReasons.push('dpp_insured')
  else if (facts.otherHealthInsurance !== 'yes') { dppReasons.push('self_health'); if (facts.otherHealthInsurance === 'no') dppNet -= selfHealth; if (dppRisk === 'ok') dppRisk = 'warn' }
  if (!facts.declarationHere) dppReasons.push('declaration_elsewhere')
  if (allowance) dppReasons.push('tools_allowance')
  dppReasons.push('oopp_company')
  options.push({ kind: 'dpp', pay: dpp, workerNet: dppNet, firmCost: dpp.employerCost + allowance, wedge: 0, risk: dppRisk, reasons: dppReasons })

  const hpp = payMonth({ year, kind: 'hpp', items, declaration: facts.declarationHere })
  options.push({ kind: 'hpp', pay: hpp, workerNet: (hpp.net ?? 0) + allowance, firmCost: hpp.employerCost + allowance, wedge: 0, risk: 'ok',
    reasons: [...(facts.declarationHere ? [] : ['declaration_elsewhere' as const]), ...(allowance ? ['tools_allowance' as const] : []), 'oopp_company'] })

  const gross = dpp.gross
  const svarc = svarcRisk(facts.osvc)
  const band = facts.osvc.pausalBand
  const osvcReasons: Reason[] = ['osvc_own_costs']
  if (svarc.level === 'high') osvcReasons.push('svarc_high'); else if (svarc.level === 'medium') osvcReasons.push('svarc_medium')
  if (band === 0) osvcReasons.push('pausal_unknown')
  const pausal = band === 0 ? PAUSAL_2027[1] : PAUSAL_2027[band]
  options.push({ kind: 'osvc', pay: null, workerNet: gross - pausal, firmCost: gross, wedge: 0,
    risk: svarc.level === 'high' ? 'block' : svarc.level === 'medium' ? 'warn' : 'ok', reasons: osvcReasons })

  options.push({ kind: 'fuska', pay: null, workerNet: gross, firmCost: gross, wedge: 0, risk: 'block', reasons: ['fuska_illegal'] })
  for (const o of options) o.wedge = o.firmCost - o.workerNet
  return options
}

/* The best form: legal (not blocked), the smallest wedge between what the firm pays and what the worker gets; a warning
   loses to an equal-or-near option without one (within 300 Kč). */
export function recommend(options: readonly FormOption[]): FormOption | null {
  const legal = options.filter((o) => o.risk !== 'block')
  if (!legal.length) return null
  const score = (o: FormOption) => o.wedge + (o.risk === 'warn' ? 300 : 0)
  return [...legal].sort((a, b) => score(a) - score(b))[0]
}

export const REASON_LABEL: Record<Reason, [string, string]> = {
  dpp_year_hours: ['DPP — максимум 300 годин на рік у вас; цей місяць перевищить ліміт', 'DPP max. 300 h ročně u jednoho zaměstnavatele'],
  dpp_insured: ['DPP вище ліміту — платиться повне страхування', 'DPP nad limitem — plné pojištění'],
  self_health: ['Немає іншого медичного страхування — людина платитиме його сама (≈13,5 % мінімалки)', 'Bez jiného zdravotního pojištění — platí si sám (OBZP)'],
  svarc_high: ['OSVČ виглядає як прихований найманий працівник (švarcsystém) — штраф фірмі до 10 млн Kč', 'Znaky závislé práce — riziko švarcsystému'],
  svarc_medium: ['Частина ознак незалежності відсутня — виправте умови співпраці', 'Část znaků nezávislosti chybí'],
  pausal_unknown: ['Паушальне пасмо не вказане — взято перше', 'Pásmo paušální daně neuvedeno — počítáno 1. pásmo'],
  oopp_company: ['Засоби захисту (OOPP) для працівника купує фірма — це її витрата', 'OOPP hradí zaměstnavatel'],
  tools_allowance: ['Компенсація за власний інструмент — без податку й страхування', 'Náhrada za opotřebení vlastního nářadí — osvobozena'],
  declaration_elsewhere: ['Prohlášení підписане в іншого роботодавця — без знижки 2 570 Kč', 'Prohlášení podepsáno jinde — bez slevy'],
  fuska_illegal: ['Без договору — нелегальна робота, не пропонується', 'Bez smlouvy — nelegální práce'],
  osvc_own_costs: ['OSVČ сам платить податок і страхування (паушально) та свої витрати', 'OSVČ si odvody a náklady platí sám'],
}

/* Stored JSON → safe values (unknown keys dropped, wrong types fall back to the cautious default). */
const bool = (v: unknown, d: boolean) => typeof v === 'boolean' ? v : d
export function parseFacts(raw: unknown): WorkerFacts {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const s = o.osvc && typeof o.osvc === 'object' ? o.osvc as Record<string, unknown> : {}
  const d = DEFAULT_FACTS
  const band = s.pausalBand === 1 || s.pausalBand === 2 || s.pausalBand === 3 ? s.pausalBand : 0
  const hours = typeof o.dppHoursThisYear === 'number' && o.dppHoursThisYear >= 0 && o.dppHoursThisYear <= 10000 ? o.dppHoursThisYear : 0
  return { otherHealthInsurance: o.otherHealthInsurance === 'yes' || o.otherHealthInsurance === 'no' ? o.otherHealthInsurance : 'unknown',
    declarationHere: bool(o.declarationHere, d.declarationHere), dppHoursThisYear: hours,
    osvc: { ownTools: bool(s.ownTools, false), otherClients: bool(s.otherClients, false), pricedPerJob: bool(s.pricedPerJob, false),
      canSubstitute: bool(s.canSubstitute, false), ownSchedule: bool(s.ownSchedule, false), pausalBand: band } }
}
export function parseEquipment(raw: unknown): Equipment {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const who = (v: unknown): Provided => v === 'worker' ? 'worker' : 'company'
  const allowance = typeof o.ownToolsAllowance === 'number' && o.ownToolsAllowance >= 0 && o.ownToolsAllowance <= 20000 ? Math.round(o.ownToolsAllowance) : 0
  return { tools: who(o.tools), clothing: who(o.clothing), ownToolsAllowance: allowance }
}
