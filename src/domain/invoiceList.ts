/* All invoices of the company in one list (sidebar «Фактури»): filters, search, totals.
   ДЕМО invoices are listed (to learn) but never counted in the totals. */
import { isDemoName } from './demoWorkspace'

export type ListInvoice = {
  id: string; projectId: string; projectName: string; number: string; kind: 'advance' | 'progress' | 'final'; title: string
  amountCents: number; issuedOn: string; dueOn: string; paidOn: string | null; status: 'issued' | 'paid' | 'cancelled'
}
export type InvoiceFilter = 'all' | 'open' | 'overdue' | 'paid' | 'cancelled'
export type InvoiceState = 'open' | 'overdue' | 'paid' | 'cancelled'

export function invoiceState(i: Pick<ListInvoice, 'status' | 'dueOn'>, today: string): InvoiceState {
  if (i.status === 'paid') return 'paid'
  if (i.status === 'cancelled') return 'cancelled'
  return i.dueOn < today ? 'overdue' : 'open'
}

export const daysLate = (dueOn: string, today: string) =>
  Math.max(0, Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(dueOn + 'T12:00:00Z')) / 86400000))

const ORDER: Record<InvoiceState, number> = { overdue: 0, open: 1, paid: 2, cancelled: 3 }

/* Overdue first (oldest due first), then waiting by due date, then paid/cancelled newest first. */
export function filterInvoices(list: ListInvoice[], filter: InvoiceFilter, search: string, today: string, month = ''): ListInvoice[] {
  const q = search.trim().toLocaleLowerCase('uk')
  return list.filter(i => {
    const s = invoiceState(i, today)
    if (filter === 'open' && s !== 'open' && s !== 'overdue') return false
    if (filter !== 'all' && filter !== 'open' && s !== filter) return false
    if (month && i.issuedOn.slice(0, 7) !== month) return false
    return !q || (i.number + ' ' + i.projectName + ' ' + i.title).toLocaleLowerCase('uk').includes(q)
  }).sort((a, b) => {
    const sa = invoiceState(a, today), sb = invoiceState(b, today)
    if (sa !== sb) return ORDER[sa] - ORDER[sb]
    if (sa === 'overdue' || sa === 'open') return a.dueOn.localeCompare(b.dueOn)
    return b.issuedOn.localeCompare(a.issuedOn)
  })
}

export function invoiceListTotals(list: ListInvoice[], today: string, demoMode = false) {
  const t = { issuedCents: 0, paidCents: 0, openCents: 0, overdueCents: 0, overdueCount: 0, count: { all: 0, open: 0, overdue: 0, paid: 0, cancelled: 0 } as Record<InvoiceFilter, number> }
  for (const i of list) {
    const s = invoiceState(i, today), demo = isDemoName(i.projectName)
    t.count.all++; t.count[s]++; if (s === 'overdue') t.count.open++
    if (demo !== demoMode || s === 'cancelled') continue
    t.issuedCents += i.amountCents
    if (s === 'paid') t.paidCents += i.amountCents
    else { t.openCents += i.amountCents; if (s === 'overdue') { t.overdueCents += i.amountCents; t.overdueCount++ } }
  }
  return t
}

export const issueMonths = (list: ListInvoice[]) => [...new Set(list.map(i => i.issuedOn.slice(0, 7)))].sort().reverse()
