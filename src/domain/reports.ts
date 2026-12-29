/* Sidebar «Звітність»: profit per object and for the company, for one month or for the whole time.
   Labor = timesheet hours × rate × employer factor (HPP adds insurance). Own costs = materials, transport and
   other costs the company pays, from the estimate. ДЕМО is never part of a report. Amounts are in cents. */
import { isDemoName } from './demoWorkspace'
import { employerFactor } from './workProfit'
import type { PayKind } from './payroll'

export type ReportProject = { id: string; name: string; customer: string; contractCents: number; ownCostsCents: number; workStatus: string }
export type ReportInvoice = { projectId: string; amountCents: number; status: 'issued' | 'paid' | 'cancelled'; issuedOn: string; paidOn: string | null }
export type ReportLog = { projectId: string | null; memberId: string; workDate: string; hours: number; rateCents: number | null }
export type ReportPeriod = { month: string } | 'all' // month = 'YYYY-MM'
/* A confirmed receipt (from Telegram or the web): real money spent on the object. */
export type ReportReceipt = { projectId: string; amountCents: number; date: string }

export type ReportRow = {
  id: string; name: string; customer: string; workStatus: string
  contractCents: number; invoicedCents: number; paidCents: number
  hours: number; laborCents: number; ownCostsCents: number
  profitCents: number; marginPct: number | null; noRateHours: number; receiptsCents: number
}

const inPeriod = (date: string | null, p: ReportPeriod) => !!date && (p === 'all' || date.slice(0, 7) === p.month)

/* Month: invoiced in the month minus labor of the month minus confirmed receipts of the month.
   Whole time: contract minus all labor minus own costs — the estimate's, or the receipts when they are higher. */
export function buildReport(projects: ReportProject[], invoices: ReportInvoice[], logs: ReportLog[], kinds: Map<string, PayKind>, period: ReportPeriod, receipts: ReportReceipt[] = [], demoMode = false) {
  const real = projects.filter(p => isDemoName(p.name) === demoMode)
  const rows: ReportRow[] = real.map(p => {
    const inv = invoices.filter(i => i.projectId === p.id && i.status !== 'cancelled')
    const invoicedCents = inv.filter(i => inPeriod(i.issuedOn, period)).reduce((s, i) => s + i.amountCents, 0)
    const paidCents = inv.filter(i => i.status === 'paid' && inPeriod(i.paidOn, period)).reduce((s, i) => s + i.amountCents, 0)
    let hours = 0, laborCents = 0, noRateHours = 0
    for (const l of logs) {
      if (l.projectId !== p.id || !inPeriod(l.workDate, period)) continue
      hours += l.hours
      if (!l.rateCents) { noRateHours += l.hours; continue }
      laborCents += Math.round(l.hours * l.rateCents * employerFactor(kinds.get(l.memberId) ?? 'unset', Number(l.workDate.slice(0, 4))))
    }
    const receiptsCents = receipts.filter(r => r.projectId === p.id && inPeriod(r.date, period)).reduce((t, r) => t + r.amountCents, 0)
    const ownCostsCents = period === 'all' ? Math.max(p.ownCostsCents, receiptsCents) : receiptsCents
    const base = period === 'all' ? p.contractCents : invoicedCents
    const profitCents = base - laborCents - ownCostsCents
    return { id: p.id, name: p.name, customer: p.customer, workStatus: p.workStatus, contractCents: p.contractCents, invoicedCents, paidCents, hours, laborCents, ownCostsCents, profitCents, marginPct: base > 0 ? Math.round(profitCents / base * 1000) / 10 : null, noRateHours, receiptsCents }
  }).filter(r => period === 'all' ? r.contractCents > 0 || r.hours > 0 || r.invoicedCents > 0 : r.hours > 0 || r.invoicedCents > 0 || r.paidCents > 0 || r.receiptsCents > 0)
    .sort((a, b) => b.profitCents - a.profitCents)
  const sum = (k: keyof ReportRow) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0)
  const baseTotal = period === 'all' ? sum('contractCents') : sum('invoicedCents')
  const profitCents = sum('profitCents')
  return {
    rows,
    total: { contractCents: sum('contractCents'), invoicedCents: sum('invoicedCents'), paidCents: sum('paidCents'), hours: sum('hours'), laborCents: sum('laborCents'), ownCostsCents: sum('ownCostsCents'), profitCents, marginPct: baseTotal > 0 ? Math.round(profitCents / baseTotal * 1000) / 10 : null, noRateHours: sum('noRateHours'), receiptsCents: sum('receiptsCents') },
    /* A loss only where there is something to compare: whole time, or a month with an invoice. */
    losing: rows.filter(r => r.profitCents < 0 && (period === 'all' || r.invoicedCents > 0)).map(r => r.name),
    /* Month: worked but nothing invoiced yet — a reminder to invoice, not a loss. */
    unbilled: period === 'all' ? [] : rows.filter(r => r.invoicedCents === 0 && (r.laborCents > 0 || r.receiptsCents > 0)).map(r => r.name),
  }
}

/* Months that have any data, newest first, always including the current month. */
export function reportMonths(invoices: ReportInvoice[], logs: ReportLog[], today: string): string[] {
  const set = new Set([today.slice(0, 7)])
  for (const i of invoices) { set.add(i.issuedOn.slice(0, 7)); if (i.paidOn) set.add(i.paidOn.slice(0, 7)) }
  for (const l of logs) set.add(l.workDate.slice(0, 7))
  return [...set].sort().reverse()
}

/* CSV for Excel in Czech locale: «;» separator, decimal comma, UTF-8 BOM, formula-like text neutralised. */
const cell = (v: string | number) => {
  if (typeof v === 'number') return (Math.round(v * 100) / 100).toString().replace('.', ',')
  const s = /^[=+\-@]/.test(v) ? "'" + v : v
  return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
export function reportCsv(report: ReturnType<typeof buildReport>, period: ReportPeriod, ua: boolean): string {
  const H = ua ? ['Об’єкт', 'Замовник', 'Договір, Kč', 'Виставлено, Kč', 'Отримано, Kč', 'Години', 'Праця, Kč', 'Свої витрати, Kč', 'Прибуток, Kč', 'Маржа, %']
    : ['Stavba', 'Zákazník', 'Smlouva, Kč', 'Vystaveno, Kč', 'Přijato, Kč', 'Hodiny', 'Práce, Kč', 'Vlastní náklady, Kč', 'Zisk, Kč', 'Marže, %']
  const line = (r: Omit<ReportRow, 'id' | 'workStatus'> & { name: string; customer: string }) => [r.name, r.customer, r.contractCents / 100, r.invoicedCents / 100, r.paidCents / 100, r.hours, r.laborCents / 100, r.ownCostsCents / 100, r.profitCents / 100, r.marginPct ?? ''].map(v => cell(v as string | number)).join(';')
  const title = (ua ? 'Звіт · ' : 'Přehled · ') + (period === 'all' ? (ua ? 'увесь час' : 'celé období') : period.month)
  const t = report.total
  return '\ufeff' + [cell(title), H.map(cell).join(';'), ...report.rows.map(line),
    line({ ...t, name: ua ? 'Разом' : 'Celkem', customer: '' } as never)].join('\r\n') + '\r\n'
}
