/* ASSISTANT-01: the facts Рулетка answers from. Built from the same domain rules the screens use (buildReport),
   so her numbers always match the «Звітність» screen. Compact, whole crowns, no ids or personal data. */
import type { buildReport, ReportRow } from './reports'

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
export function assistantRequest(question: string, facts: unknown, lang: AssistantLang, history: AssistantTurn[]) {
  const q = question.trim().slice(0, ASSISTANT_LIMITS.question)
  const h = history.slice(-ASSISTANT_LIMITS.history).map(t => ({ q: t.q.slice(0, ASSISTANT_LIMITS.question), a: t.a.slice(0, ASSISTANT_LIMITS.answer) }))
  return { question: q, facts, lang, history: h }
}

/* Starter questions under the input (the owner's real worries). */
export const QUICK_QUESTIONS: Record<AssistantLang, string[]> = {
  ua: ['Де я заробляю найбільше?', 'Чому об’єкт у мінусі?', 'Що виставити цього місяця?', 'Що мені зробити цього тижня?'],
  cz: ['Kde vydělávám nejvíc?', 'Proč je stavba v mínusu?', 'Co vyfakturovat tento měsíc?', 'Co mám udělat tento týden?'],
}
