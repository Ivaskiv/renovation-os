/* Monthly customer invoicing (P10) and the deadline calendar.
   Rule used (Czech practice for work invoiced by months, "dílčí plnění"): the month of work is the period,
   DUZP = last day of that month, the invoice is issued by the 15th of the next month (VAT payers must, others should).
   Amount suggestion = contract price × share of the whole job done in that month (person-days in the month / all person-days),
   never more than what is left to invoice. Pure: today comes in as an argument. */
export type BillingProject = { id: string; name: string; contractCents: number | null; workStatus: string; totalDays: number | null }
export type BillingInvoice = { projectId: string; number: string; kind: 'advance' | 'progress' | 'final'; amountCents: number; status: 'issued' | 'paid' | 'cancelled'; issuedOn: string; dueOn: string; periodMonth: string | null }
export type MonthWork = { projectId: string; month: string; days: number } /* month = 'YYYY-MM-01' */
export type BillSuggestion = { projectId: string; name: string; month: string; days: number; amountCents: number | null; deadline: string; overdue: boolean; share: number | null }
export type CalendarItem =
  | { kind: 'issue'; date: string; overdue: boolean; projectId: string; name: string; month: string; amountCents: number | null }
  | { kind: 'due'; date: string; overdue: boolean; projectId: string; name: string; number: string; amountCents: number }

export const ISSUE_DAY = 15
export const DUE_DAYS = 14
export const CALENDAR_AHEAD_DAYS = 45

export const monthOf = (iso: string) => iso.slice(0, 7) + '-01'
export function nextMonth(month: string): string {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7))
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
}
export function monthEnd(month: string): string {
  const d = new Date(nextMonth(month) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10)
}
export const issueDeadline = (month: string) => nextMonth(month).slice(0, 8) + String(ISSUE_DAY).padStart(2, '0')
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

const live = (invoices: readonly BillingInvoice[], projectId: string) => invoices.filter(i => i.projectId === projectId && i.status !== 'cancelled')
export const invoicedCents = (invoices: readonly BillingInvoice[], projectId: string) => live(invoices, projectId).reduce((s, i) => s + i.amountCents, 0)

/* Finished months with work on the object that no invoice covers yet. The current month waits until it ends. */
export function monthlySuggestions(projects: readonly BillingProject[], invoices: readonly BillingInvoice[], work: readonly MonthWork[], today: string): BillSuggestion[] {
  const current = monthOf(today), out: BillSuggestion[] = []
  for (const p of projects) {
    const mine = live(invoices, p.id)
    if (mine.some(i => i.kind === 'final')) continue
    const covered = new Set(mine.map(i => i.periodMonth).filter(Boolean))
    let left = p.contractCents === null ? null : p.contractCents - invoicedCents(invoices, p.id)
    if (left !== null && left <= 0) continue
    const months = work.filter(w => w.projectId === p.id && w.days > 0 && w.month < current && !covered.has(w.month)).sort((a, b) => a.month.localeCompare(b.month))
    for (const w of months) {
      const share = p.totalDays && p.totalDays > 0 ? Math.min(1, w.days / p.totalDays) : null
      let amount = share !== null && p.contractCents !== null ? Math.round(p.contractCents * share / 100) * 100 : null
      if (amount !== null && left !== null) { amount = Math.min(amount, left); left -= amount }
      const deadline = issueDeadline(w.month)
      out.push({ projectId: p.id, name: p.name, month: w.month, days: Math.round(w.days * 10) / 10, amountCents: amount && amount > 0 ? amount : null, deadline, overdue: today > deadline, share })
    }
  }
  return out.sort((a, b) => a.deadline.localeCompare(b.deadline) || a.name.localeCompare(b.name))
}

/* One list of dates the owner must not miss: invoices to issue and payments to receive. */
export function billingCalendar(suggestions: readonly BillSuggestion[], invoices: readonly BillingInvoice[], names: ReadonlyMap<string, string>, today: string): CalendarItem[] {
  const until = addDays(today, CALENDAR_AHEAD_DAYS)
  const items: CalendarItem[] = suggestions.map(s => ({ kind: 'issue', date: s.deadline, overdue: s.overdue, projectId: s.projectId, name: s.name, month: s.month, amountCents: s.amountCents }))
  for (const i of invoices) if (i.status === 'issued' && i.dueOn <= until)
    items.push({ kind: 'due', date: i.dueOn, overdue: i.dueOn < today, projectId: i.projectId, name: names.get(i.projectId) ?? '—', number: i.number, amountCents: i.amountCents })
  return items.sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.date.localeCompare(b.date))
}

const MONTHS_UA = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень']
const MONTHS_CZ = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec']
export const monthName = (month: string, ua: boolean) => (ua ? MONTHS_UA : MONTHS_CZ)[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4)
