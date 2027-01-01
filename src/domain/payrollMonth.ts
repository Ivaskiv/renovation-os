/* Payroll month (P11b): hours of a month → one pay line per person, the plan → hours, and the accountant export.
   The calculation itself is payroll.ts; this file only groups worklogs and members. */

import { payMonth, type PayResult } from './payroll'
import { travelMonth, type TravelPolicy } from './travel'
import type { Engagement } from './crew'

export type Payout = { member_id: string; month: string; kind: 'advance' | 'bonus' | 'invoice'; amount_cents: number; paid_on?: string | null; source?: string }
export type Worklog = { id?: string; member_id: string; project_id: string | null; work_date: string; hours: number; rate_cents: number | null; source?: 'plan' | 'owner' | 'telegram' | 'import' }
export type PayMember = { id: string; name: string; engagement: Engagement | null; tax_declaration?: boolean; hourly_rate_cents?: number | null; active?: boolean }
export type PayLine = { member: PayMember; hours: number; days: number; result: PayResult; travel: number; advances: number; bonus: number; toPay: number; travelSource: string | null; travelBlocked: import('./travel').TravelBlock | null }
export type MonthStatus = 'draft' | 'checked' | 'paid'
export const DEFAULT_DAY_HOURS = 8

export const monthStart = (iso: string) => iso.slice(0, 7) + '-01'
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return month.slice(0, 8) + String(last).padStart(2, '0')
}
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-01'
}
export const inMonth = (month: string, iso: string) => iso >= month && iso <= monthEnd(month)

/* Planned days → worklogs to add: only days up to today, inside the month, not logged yet for that person and object. */
export function planToWorklogs(month: string, today: string, plan: readonly { member_id: string; project_id: string; work_date: string }[],
  logs: readonly Worklog[], hours = DEFAULT_DAY_HOURS): Worklog[] {
  const have = new Set(logs.map((l) => l.member_id + '|' + l.project_id + '|' + l.work_date))
  return plan.filter((a) => inMonth(month, a.work_date) && a.work_date <= today && !have.has(a.member_id + '|' + a.project_id + '|' + a.work_date))
    .map((a) => ({ member_id: a.member_id, project_id: a.project_id, work_date: a.work_date, hours, rate_cents: null, source: 'plan' as const }))
}

/* One line per person who worked this month (or is active), with the rate of each worklog (or the current rate). */
export function payLines(month: string, members: readonly PayMember[], logs: readonly Worklog[], policy?: TravelPolicy, payouts: readonly Payout[] = []): PayLine[] {
  const year = Number(month.slice(0, 4))
  const mine = logs.filter((l) => inMonth(month, l.work_date))
  /* PAY-01: an advance started in the app but not yet paid (no paid_on) is not money the worker has got */
  const paid = payouts.filter((x) => x.month === month && x.kind !== 'invoice' && !(x.source === 'owner' && !x.paid_on))
  return members.filter((m) => m.active !== false || mine.some((l) => l.member_id === m.id) || paid.some((x) => x.member_id === m.id)).map((member) => {
    const own = mine.filter((l) => l.member_id === member.id)
    const bonus = paid.filter((x) => x.member_id === member.id && x.kind === 'bonus').reduce((a, x) => a + x.amount_cents, 0)
    const advances = paid.filter((x) => x.member_id === member.id && x.kind === 'advance').reduce((a, x) => a + x.amount_cents, 0) / 100
    /* A bonus ("ЗП+") is pay too: it joins the gross as one item without hours. */
    const items = [...own.map((l) => ({ hours: Number(l.hours), rate_cents: l.rate_cents ?? member.hourly_rate_cents ?? 0, project_id: l.project_id })),
      ...(bonus ? [{ hours: 1, rate_cents: bonus, project_id: null }] : [])]
    const perDay = new Map<string, number>()
    for (const l of own) perDay.set(l.work_date, (perDay.get(l.work_date) ?? 0) + Number(l.hours))
    const trips = policy ? travelMonth(member.engagement, [...perDay.values()].map((hours) => ({ hours })), policy, year) : null
    const result = payMonth({ year, kind: member.engagement, items, declaration: member.tax_declaration === true })
    const travel = trips?.total ?? 0
    return { member, hours: own.reduce((s, l) => s + Number(l.hours), 0), days: perDay.size, result, advances, bonus: bonus / 100,
      toPay: Math.round(((result.net ?? result.gross) + travel - advances) * 100) / 100,
      travel: trips?.total ?? 0, travelSource: trips && trips.total > 0 ? trips.source : null,
      travelBlocked: trips && policy && (policy.stravne || policy.vehicle !== 'none') && (member.engagement === 'hpp' || member.engagement === 'dpp') ? trips.blocked : null }
  }).sort((a, b) => a.member.name.localeCompare(b.member.name, 'cs'))
}

export function totals(lines: readonly PayLine[]) {
  const r = lines.reduce((t, l) => ({ gross: t.gross + l.result.gross, net: t.net + (l.result.net ?? 0) + l.travel, employerCost: t.employerCost + l.result.employerCost + l.travel,
    hours: t.hours + l.hours, travel: t.travel + l.travel }), { gross: 0, net: 0, employerCost: 0, hours: 0, travel: 0 })
  /* People without a chosen form have no "на руки" yet: count them instead of adding 0. */
  const unset = lines.filter(l => l.result.kind === 'unset' && l.hours > 0).length
  return { ...r, unset, net: Math.round(r.net * 100) / 100, employerCost: Math.round(r.employerCost * 100) / 100, travel: Math.round(r.travel * 100) / 100 }
}

/* What gets frozen when the owner marks the month checked. */
export function snapshotOf(month: string, version: number, lines: readonly PayLine[]) {
  return { month, version, lines: lines.map((l) => ({ member_id: l.member.id, name: l.member.name, kind: l.result.kind, hours: l.hours,
    gross: l.result.gross, employee: l.result.employee, employer: l.result.employer, net: l.result.net, employerCost: l.result.employerCost,
    byProject: l.result.byProject, warnings: l.result.warnings, travel: l.travel, advances: l.advances, toPay: l.toPay })), totals: totals(lines) }
}

/* CSV for the accountant: ; separated (Czech Excel), amounts in whole Kč, first line is the header. */
export function accountantCsv(month: string, version: number, lines: readonly PayLine[]): string {
  const esc = (v: string | number | null) => { const s = v === null ? '' : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s }
  const head = ['měsíc', 'verze', 'jméno', 'forma', 'hodiny', 'dny', 'hrubá', 'soc. zaměstnanec', 'zdr. zaměstnanec', 'daň', 'srážková', 'čistá', 'soc. firma', 'zdr. firma', 'cestovní náhrady', 'náklad firmy', 'zálohy', 'k výplatě', 'upozornění']
  const rows = lines.map((l) => [month.slice(0, 7), version, l.member.name, l.result.kind, l.hours, l.days, l.result.gross, l.result.employee.social, l.result.employee.health,
    l.result.employee.tax, l.result.employee.withholding ? 'ano' : 'ne', l.result.net, l.result.employer.social, l.result.employer.health, l.travel, l.result.employerCost + l.travel, l.advances, l.toPay, l.result.warnings.join(' ')])
  return [head, ...rows].map((r) => r.map(esc).join(';')).join('\r\n') + '\r\n'
}

/* Which buttons the month offers in each state. */
export function monthActions(status: MonthStatus): ('check' | 'pay' | 'reopen' | 'fill' | 'edit')[] {
  if (status === 'draft') return ['fill', 'edit', 'check']
  if (status === 'checked') return ['pay', 'reopen']
  return ['reopen']
}

/* Months that have hours or payouts, newest first: shown as quick links so imported months are one click away. */
export function monthsWithData(dates: readonly string[], payoutMonths: readonly string[]): string[] {
  return [...new Set([...dates.map(monthStart), ...payoutMonths.map(monthStart)])].sort().reverse()
}
/* Lines with nothing this month go into one short "no hours" row instead of a card each. */
export function splitIdle(lines: readonly PayLine[]) {
  const idle = (l: PayLine) => l.hours === 0 && l.advances === 0 && l.bonus === 0
  return { busy: lines.filter(l => !idle(l)), idle: lines.filter(idle) }
}
