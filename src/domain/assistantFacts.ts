/* ASSISTANT-01: the facts Рулетка answers from. Built from the same domain rules the screens use (buildReport),
   so her numbers always match the «Звітність» screen. Compact, whole crowns, no ids or personal data. */
import type { buildReport, ReportRow } from './reports'
import type { PayLine, MonthStatus } from './payrollMonth'

type Report = ReturnType<typeof buildReport>
export type AssistantLang = 'ua' | 'cz'
export type AssistantTurn = { q: string; a: string }

const kc = (cents: number) => Math.round(cents / 100)
const STATUS: Record<string, string> = { in_progress: 'in progress', finished: 'finished', not_started: 'not started' }

function row(r: ReportRow) {
  return {
    name: r.name, status: STATUS[r.workStatus] ?? (r.workStatus || 'unknown'),
    contract: kc(r.contractCents), invoiced: kc(r.invoicedCents), paid: kc(r.paidCents),
    hours: Math.round(r.hours * 10) / 10, labor: kc(r.laborCents), ownCosts: kc(r.ownCostsCents), receipts: kc(r.receiptsCents),
    profit: kc(r.profitCents), marginPct: r.marginPct,
    ...(r.noRateHours > 0 ? { hoursWithoutRate: Math.round(r.noRateHours * 10) / 10 } : {}),
  }
}
function block(r: Report) {
  const t = r.total
  return {
    total: { contract: kc(t.contractCents), invoiced: kc(t.invoicedCents), paid: kc(t.paidCents), hours: Math.round(t.hours * 10) / 10, labor: kc(t.laborCents), ownCosts: kc(t.ownCostsCents), profit: kc(t.profitCents), marginPct: t.marginPct, hoursWithoutRate: Math.round(t.noRateHours * 10) / 10 },
    objects: r.rows.slice(0, 30).map(row), losing: r.losing, unbilled: r.unbilled,
  }
}

export function buildFacts(a: { company: string; today: string; screen: string; demo: boolean; allTime: Report; month: Report; monthKey: string }) {
  return {
    company: a.company, today: a.today, currency: 'CZK (whole crowns)', screen: a.screen, demo: a.demo,
    rules: 'allTime profit = contract − labor − own costs (estimate or receipts, the higher); month profit = invoiced − labor − receipts of the month. Labor = hours × rate × employer factor. hoursWithoutRate → profit is overstated.',
    allTime: block(a.allTime), [`month_${a.monthKey}`]: block(a.month),
  }
}

/* Request validation shared by the screen and the edge function. */
export const ASSISTANT_LIMITS = { question: 500, facts: 40000, history: 4, answer: 1500 }
export function assistantRequest(question: string, facts: unknown, lang: AssistantLang, history: AssistantTurn[], mode: 'answer' | 'command' = 'answer') {
  const q = question.trim().slice(0, ASSISTANT_LIMITS.question)
  const h = history.slice(-ASSISTANT_LIMITS.history).map(t => ({ q: t.q.slice(0, ASSISTANT_LIMITS.question), a: t.a.slice(0, ASSISTANT_LIMITS.answer) }))
  return { question: q, facts, lang, history: h, mode }
}

/* Starter questions under the input (the owner's real worries). */
export const QUICK_QUESTIONS: Record<AssistantLang, string[]> = {
  ua: ['Кому й скільки треба заплатити?', 'Де я заробляю найбільше?', 'Хто де працює цього тижня?', 'Що мені зробити цього тижня?'],
  cz: ['Komu a kolik mám zaplatit?', 'Kde vydělávám nejvíc?', 'Kdo kde pracuje tento týden?', 'Co mám udělat tento týden?'],
}

/* ASSISTANT-02: crew facts — what each person is owed (same payLines as «Фінанси та виплати») and the coming week.
   First names only; amounts in whole crowns; a month marked «paid» owes nothing. */

const FORM: Record<string, string> = { osvc: 'OSVČ (invoices himself)', dpp: 'DPP', hpp: 'HPP (employee)', fuska: 'fuška (cash)', unset: 'form not chosen' }
const first = (name: string) => name.trim().split(/\s+/)[0] ?? name

function payBlock(status: MonthStatus, lines: readonly PayLine[]) {
  const workers = lines.filter(l => l.hours > 0 || l.advances > 0 || l.bonus > 0).slice(0, 30).map(l => ({
    name: first(l.member.name), form: FORM[l.result.kind] ?? l.result.kind, hours: Math.round(l.hours * 10) / 10, days: l.days,
    gross: Math.round(l.result.gross), toPay: status === 'paid' ? 0 : Math.round(l.toPay), advancesPaid: Math.round(l.advances),
    ...(l.result.kind === 'unset' ? { note: 'choose the work form to get the amount' } : {}),
    ...(l.result.warnings.length ? { warnings: l.result.warnings } : {}),
  }))
  return { status, owedTotal: workers.reduce((s, w) => s + w.toPay, 0), workers }
}

export type ScheduleDay = { date: string; project: string; people: string[] }
export function crewFacts(a: { month: string; status: MonthStatus; lines: readonly PayLine[]; prevMonth: string; prevStatus: MonthStatus; prevLines: readonly PayLine[];
  week: readonly ScheduleDay[]; activeProjects: readonly string[] }) {
  const covered = new Set(a.week.map(d => d.project))
  return {
    payrollRules: 'toPay = net (or gross for OSVČ/fuška) + travel − advances already paid. Month status: draft → checked → paid; paid months owe nothing.',
    payroll: { [`month_${a.month}`]: payBlock(a.status, a.lines), ...(a.prevStatus !== 'paid' ? { [`month_${a.prevMonth}`]: payBlock(a.prevStatus, a.prevLines) } : {}) },
    next7days: a.week.slice(0, 60).map(d => ({ date: d.date, project: d.project, people: d.people.map(first) })),
    activeObjectsWithoutCrewNext7days: a.activeProjects.filter(p => !covered.has(p)).slice(0, 20),
  }
}
