/* Deadline planner: puts free people on sites so every object is finished by its deadline,
   and when that is impossible says exactly what helps (Saturdays, +N people, more people per site, a later deadline).
   Work is measured in person-days at normal speed (speed 1 = norm, 8 h). Pure: no dates from the clock, no I/O. */
import type { WorkingEstimate } from '../features/estimates/types'
import { hundredths, sectionSum } from '../features/estimates/utils/estimate'
import { normKey, suggestedNorm } from './workProfit'

export type PlanProject = { id: string; name: string; start: string | null; deadline: string | null; needDays: number }
export type PlanMember = { id: string; name: string; speed: number; active: boolean }
export type PlanCell = { member_id: string; project_id: string; work_date: string }
export type PlanOptions = { from: string; saturdays: boolean; maxPerSite: number; fixed?: readonly PlanCell[]; extraPeople?: number; horizon?: number }
export type ProjectOutcome = { id: string; name: string; deadline: string | null; needDays: number; finish: string | null; lateDays: number; peak: number }
export type Advice =
  | { kind: 'saturdays' }
  | { kind: 'people'; count: number }
  | { kind: 'perSite'; count: number }
  | { kind: 'startNow'; projectId: string; name: string }
  | { kind: 'deadline'; projectId: string; name: string; date: string }
  | { kind: 'never'; projectId: string; name: string }
export type Plan = { cells: PlanCell[]; outcomes: ProjectOutcome[]; allOnTime: boolean; idleDays: number }

export const HOURS_PER_DAY = 8
export const PER_SITE_CHOICES = [2, 3, 4, 6, 8]

const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const weekday = (iso: string) => new Date(iso + 'T12:00:00Z').getUTCDay()
export const isPlanDay = (iso: string, saturdays: boolean) => { const w = weekday(iso); return w !== 0 && (saturdays || w !== 6) }

/* Work days in [from, to] inclusive. */
export function workdaysBetween(from: string, to: string, saturdays: boolean): number {
  let n = 0
  for (let d = from; d <= to; d = addDays(d, 1)) if (isPlanDay(d, saturdays)) n++
  return n
}

/* Labor money in the estimate (section "Праця" + labor linked to work rows), in cents. */
export function laborCents(doc: WorkingEstimate | null | undefined): number {
  if (!doc) return 0
  const section = sectionSum(doc.rows.labor ?? [], 'labor') ?? 0n
  const linked = (doc.rows.work ?? []).reduce((sum, row) => sum + (hundredths(String(row.costs?.labor ?? '')) ?? 0n), 0n)
  return Number(section + linked)
}

/* Person-days still to do: labor money / (average crew rate × 8 h) minus days already worked. Null = the owner must say. */
export function remainingDays(labor: number, avgRateCents: number | null, doneDays: number): number | null {
  if (!labor || !avgRateCents) return null
  return Math.max(0, Math.round((labor / (avgRateCents * HOURS_PER_DAY) - doneDays) * 10) / 10)
}

export function averageRate(rates: readonly (number | null | undefined)[]): number | null {
  const ok = rates.filter((r): r is number => typeof r === 'number' && r > 0)
  return ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null
}

export function planSchedule(projects: readonly PlanProject[], members: readonly PlanMember[], o: PlanOptions): Plan {
  const horizon = o.horizon ?? 260
  const crew = [...members.filter(m => m.active).map(m => ({ id: m.id, speed: m.speed > 0 ? m.speed : 1, real: true })),
    ...Array.from({ length: o.extraPeople ?? 0 }, (_, i) => ({ id: 'extra-' + i, speed: 1, real: false }))].sort((a, b) => b.speed - a.speed)
  const left = new Map(projects.map(p => [p.id, Math.max(0, p.needDays)]))
  const finish = new Map<string, string | null>(projects.map(p => [p.id, p.needDays > 0 ? null : o.from]))
  const peak = new Map(projects.map(p => [p.id, 0]))
  const fixedByDay = new Map<string, PlanCell[]>()
  for (const c of o.fixed ?? []) if (c.work_date >= o.from) fixedByDay.set(c.work_date, [...(fixedByDay.get(c.work_date) ?? []), c])
  const speedOf = new Map(crew.map(m => [m.id, m.speed]))
  const cells: PlanCell[] = []
  let idleDays = 0
  const byDeadline = [...projects].sort((a, b) => (a.deadline ?? '9999') .localeCompare(b.deadline ?? '9999') || a.name.localeCompare(b.name))
  for (let day = o.from, n = 0; n < horizon && [...left.values()].some(v => v > 1e-9); day = addDays(day, 1)) {
    if (!isPlanDay(day, o.saturdays)) continue
    n++
    const busy = new Set<string>(), today = new Map<string, { speed: number; count: number }>()
    const put = (memberId: string, projectId: string, speed: number) => {
      const t = today.get(projectId) ?? { speed: 0, count: 0 }; t.speed += speed; t.count++; today.set(projectId, t); busy.add(memberId)
    }
    for (const c of fixedByDay.get(day) ?? []) put(c.member_id, c.project_id, speedOf.get(c.member_id) ?? 1)
    const open = byDeadline.filter(p => (left.get(p.id) ?? 0) > 1e-9 && (!p.start || p.start <= day))
    const free = () => crew.filter(m => !busy.has(m.id))
    const assign = (p: PlanProject, m: { id: string; speed: number; real: boolean }) => { put(m.id, p.id, m.speed); if (m.real) cells.push({ member_id: m.id, project_id: p.id, work_date: day }) }
    /* 1. Earliest deadline first: give each site the pace it needs to finish on time. */
    for (const p of open) {
      const daysLeft = p.deadline && p.deadline >= day ? workdaysBetween(day, p.deadline, o.saturdays) : 1
      const need = (left.get(p.id) ?? 0) / Math.max(1, daysLeft)
      for (const m of free()) { const t = today.get(p.id); if ((t?.speed ?? 0) >= need - 1e-9 || (t?.count ?? 0) >= o.maxPerSite) break; assign(p, m) }
    }
    /* 2. Nobody idle while there is work: extra people finish the most urgent sites earlier. */
    for (const p of open) for (const m of free()) {
      const t = today.get(p.id); if ((t?.count ?? 0) >= o.maxPerSite || (t?.speed ?? 0) >= (left.get(p.id) ?? 0) - 1e-9) break; assign(p, m)
    }
    idleDays += crew.filter(m => m.real && !busy.has(m.id)).length * (open.length ? 1 : 0)
    for (const [id, t] of today) {
      if (!left.has(id)) continue
      const rest = (left.get(id) ?? 0) - t.speed
      peak.set(id, Math.max(peak.get(id) ?? 0, t.count))
      if ((left.get(id) ?? 0) > 1e-9 && rest <= 1e-9) finish.set(id, day)
      left.set(id, Math.max(0, rest))
    }
  }
  const outcomes = projects.map(p => {
    const f = finish.get(p.id) ?? null
    const lateDays = !p.deadline ? 0 : f === null ? Infinity : f > p.deadline ? workdaysBetween(addDays(p.deadline, 1), f, o.saturdays) : 0
    return { id: p.id, name: p.name, deadline: p.deadline, needDays: p.needDays, finish: f, lateDays, peak: peak.get(p.id) ?? 0 }
  })
  return { cells, outcomes, allOnTime: outcomes.every(x => x.lateDays === 0 && (x.finish !== null || x.needDays <= 0)), idleDays }
}

/* What makes everything fit, cheapest change first. Only suggested when the current plan is late. */
export function planAdvice(projects: readonly PlanProject[], members: readonly PlanMember[], o: PlanOptions, plan = planSchedule(projects, members, o)): Advice[] {
  if (plan.allOnTime) return []
  const out: Advice[] = []
  if (!o.saturdays && planSchedule(projects, members, { ...o, saturdays: true }).allOnTime) out.push({ kind: 'saturdays' })
  for (const p of projects) if (p.start && p.start > o.from) {
    const moved = projects.map(x => x.id === p.id ? { ...x, start: null } : x)
    if (planSchedule(moved, members, o).allOnTime) out.push({ kind: 'startNow', projectId: p.id, name: p.name })
  }
  const bigger = PER_SITE_CHOICES.find(n => n > o.maxPerSite && planSchedule(projects, members, { ...o, maxPerSite: n }).allOnTime)
  if (bigger) out.push({ kind: 'perSite', count: bigger })
  for (let k = 1; k <= 6; k++) if (planSchedule(projects, members, { ...o, extraPeople: k, maxPerSite: Math.max(o.maxPerSite, bigger ?? 0) }).allOnTime) { out.push({ kind: 'people', count: k }); break }
  for (const x of plan.outcomes) if (x.lateDays > 0) out.push(x.finish ? { kind: 'deadline', projectId: x.id, name: x.name, date: x.finish } : { kind: 'never', projectId: x.id, name: x.name })
  return out
}

export function adviceText(a: Advice, ua: boolean, short: (iso: string) => string): string {
  switch (a.kind) {
    case 'saturdays': return ua ? 'Працюйте в суботи — тоді всі об’єкти встигають.' : 'Pracujte v sobotu — pak vše stihnete.'
    case 'people': return ua ? `Додайте ${a.count} ${a.count === 1 ? 'людину' : a.count < 5 ? 'людини' : 'людей'} у бригаду — тоді всі встигають.` : `Přidejte ${a.count} ${a.count === 1 ? 'člověka' : 'lidi'} do týmu — pak vše stihnete.`
    case 'perSite': return ua ? `Дозвольте до ${a.count} людей на одному об’єкті.` : `Povolte až ${a.count} lidí na jedné stavbě.`
    case 'startNow': return ua ? `Почніть «${a.name}» вже зараз, а не з дати старту.` : `Začněte „${a.name}“ hned, ne až od data zahájení.`
    case 'deadline': return ua ? `Або домовтеся з клієнтом: «${a.name}» буде готово ${short(a.date)}` : `Nebo se dohodněte se zákazníkem: „${a.name}“ bude hotové ${short(a.date)}`
    case 'never': return ua ? `«${a.name}» не встигає навіть за пів року — додайте людей.` : `„${a.name}“ nestihnete ani za půl roku — přidejte lidi.`
  }
}

/* Cells to write now: only the next `days` calendar days, only where the person has nothing yet. */
export function cellsToApply(plan: Plan, from: string, days: number, taken: readonly { member_id: string; work_date: string }[]): PlanCell[] {
  const until = addDays(from, days - 1), busy = new Set(taken.map(t => t.member_id + '|' + t.work_date))
  return plan.cells.filter(c => c.work_date >= from && c.work_date <= until && !busy.has(c.member_id + '|' + c.work_date))
}

/* MANDAYS-01: the owner should not have to count person-days. When the estimate has labour money and the crew has rates,
   days = labour ÷ (rate × 8 h); otherwise days = Σ quantity ÷ day norm of each work (the company's saved norm, else a typical
   one). Lump-sum works count their norm as days for the whole job. Days already worked are subtracted. */
export type DaysSource = 'labor' | 'norms'
export type DaysSuggestion = { days: number; source: DaysSource }
const numOf = (v: unknown) => { const x = Number(String(v ?? '').replace(/\s|\u00a0/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0 }
export function normDays(doc: WorkingEstimate | null | undefined, norms: Readonly<Record<string, number>>): number {
  if (!doc) return 0
  let days = 0
  for (const row of doc.rows.work ?? []) {
    if (row.kind && row.kind !== 'item') continue
    const name = String(row.description ?? '').trim()
    if (!name) continue
    const unit = String(row.unit ?? ''), qty = numOf(row.quantity), lump = unit === 'паушально' || String(row.quantity ?? '').trim() === ''
    const norm = norms[normKey(name, unit, lump)] ?? suggestedNorm(name, unit, lump)
    if (!(norm > 0)) continue
    days += lump ? norm : qty / norm
  }
  return days
}
export function suggestDays(doc: WorkingEstimate | null | undefined, avgRateCents: number | null, doneDays: number, norms: Readonly<Record<string, number>>): DaysSuggestion | null {
  const byLabor = remainingDays(laborCents(doc), avgRateCents, doneDays)
  if (byLabor !== null) return { days: byLabor, source: 'labor' }
  const total = normDays(doc, norms)
  if (!(total > 0)) return null
  return { days: Math.max(0, Math.round((total - doneDays) * 10) / 10), source: 'norms' }
}

/* What the cell shows: the owner's own number and an accepted suggestion are plain; a suggestion not yet confirmed is yellow;
   nothing at all asks the owner to type (orange). */
export type NeedState = { days: number | null; kind: 'typed' | 'accepted' | 'suggested' | 'missing'; source: DaysSource | null }
export function needState(typed: number | null, accepted: boolean, suggestion: DaysSuggestion | null): NeedState {
  if (typed !== null) return { days: typed, kind: 'typed', source: null }
  if (!suggestion) return { days: null, kind: 'missing', source: null }
  return { days: suggestion.days, kind: accepted ? 'accepted' : 'suggested', source: suggestion.source }
}
