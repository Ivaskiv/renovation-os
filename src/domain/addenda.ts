/* ADDENDA-01: dodatky D1, D2… — work that turns up during the job. One source of truth for the money of an addendum,
   its code on invoices and the status moves (mirrored by the database trigger addendum_guard). */
export type AddReason = 'hidden_defect' | 'customer_request' | 'regulation' | 'other'
export type AddStatus = 'draft' | 'sent' | 'approved' | 'rejected' | 'cancelled'
export type AddRow = { description: string; quantity: string; unit: string; rate: string }
export type Addendum = { id: string; project_id: string; number: number; title: string; reason: AddReason; rows: AddRow[]; customer_cents: number; cost_cents: number
  sub_cents: number; subcontract_id: string | null; proposed_by_member: string | null; status: AddStatus; invoice_id: string | null; approved_at: string | null; created_at: string }

export const ADD_MOVES: Record<AddStatus, AddStatus[]> = { draft: ['sent', 'cancelled'], sent: ['approved', 'rejected', 'draft'], rejected: ['draft'], approved: [], cancelled: [] }
export const addCode = (n: number) => 'D' + n
export const REASON: Record<AddReason, [string, string]> = {
  hidden_defect: ['виявилось під час робіт', 'zjištěno při práci'], customer_request: ['бажання замовника', 'přání zákazníka'],
  regulation: ['вимога норми / ревізії / розподільника', 'požadavek normy / revize / distributora'], other: ['інше', 'jiné'],
}
const n = (v: string) => Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0
export const rowCents = (r: AddRow) => Math.round((r.quantity.trim() ? n(r.quantity) * n(r.rate) : n(r.rate)) * 100)
export const rowsCents = (rows: AddRow[]) => rows.reduce((s, r) => s + rowCents(r), 0)
/* what the addendum leaves you: customer price − material − subcontractor. Negative = you pay from your pocket. */
export const addMargin = (a: Pick<Addendum, 'customer_cents' | 'cost_cents' | 'sub_cents'>) => a.customer_cents - a.cost_cents - a.sub_cents
export function addWarnings(a: Pick<Addendum, 'customer_cents' | 'cost_cents' | 'sub_cents' | 'rows'>): ('loss' | 'no_price' | 'no_rows')[] {
  const w: ReturnType<typeof addWarnings> = []
  if (!a.rows.length) w.push('no_rows')
  if (a.customer_cents === 0 && a.sub_cents > 0) w.push('no_price')
  if (a.customer_cents !== 0 && addMargin(a) < 0) w.push('loss')
  return w
}
/* Czech line for the customer invoice — the number ties money on the invoice to this addendum */
export const invoiceTitle = (a: Pick<Addendum, 'number' | 'title'>, estimateVersion: number | null) =>
  `Vícepráce dle dodatku č. ${addCode(a.number)}${estimateVersion ? ` k rozpočtu v${estimateVersion}` : ''}: ${a.title}`.slice(0, 160)
/* totals for the object: base contract + approved addenda (the same as project_contract_cents in the database) */
export function withAddenda(baseCents: number, list: Addendum[]) {
  const ok = list.filter(a => a.status === 'approved')
  return { total: baseCents + ok.reduce((s, a) => s + a.customer_cents, 0), extra: ok.reduce((s, a) => s + a.customer_cents, 0),
    margin: ok.reduce((s, a) => s + addMargin(a), 0), waiting: list.filter(a => a.status === 'sent' || a.status === 'draft').length,
    notInvoiced: ok.filter(a => !a.invoice_id && a.customer_cents > 0) }
}
