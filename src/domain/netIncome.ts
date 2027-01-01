/* NET-01: «Чистий дохід» — what is really left for the owner, per object and for the company, for a month or all time.
   Starts from the report of «Звітність» (revenue, crew labor with contributions, own costs) and adds what it lacks:
   subcontractors (OSVČ), addenda, the company's monthly fixed costs and the income tax. Every line says where it comes
   from, and `gaps` lists what keeps the number from being 100 % right. Amounts in cents. */
import type { ReportPeriod, ReportRow } from './reports'

export type NetSub = { projectId: string; memberId: string; priceCents: number; status: string; invoices: { amountCents: number; issuedOn: string | null; status: string }[] }
export type NetAddendum = { projectId: string; customerCents: number; costCents: number; subCents: number; status: string; approvedAt: string | null; invoiced: boolean; code: string }
export type Overhead = { title: string; cents: number }
export type FinanceSettings = { legalForm: 'sro' | 'osvc' | 'unknown'; taxPct: number | null; overheads: Overhead[] }
export type NetRow = { id: string; name: string; revenueCents: number; materialsCents: number; crewCents: number; subsCents: number; addendaCostCents: number; profitCents: number; marginPct: number | null }
export type Gap = 'no_rate' | 'no_tax' | 'no_overheads' | 'addenda_unbilled' | 'subs_unpaid' | 'vat_payer'

const inPeriod = (date: string | null, p: ReportPeriod) => !!date && (p === 'all' || date.slice(0, 7) === p.month)
export const DEFAULT_TAX: Record<FinanceSettings['legalForm'], number | null> = { sro: 21, osvc: 15, unknown: null }
const monthsBetween = (from: string, to: string) => Math.max(1, (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1)

/* report rows already carry revenue, labor (crew) and own costs; subcontractors and addenda come on top. Labor of a
   member who is on a subcontract of the same object is not counted twice (he is paid by his contract). */
export function buildNet(report: ReportRow[], subs: NetSub[], addenda: NetAddendum[], settings: FinanceSettings, period: ReportPeriod,
  opts: { today: string; firstMonth: string | null; noRateHours: number; vatPayer: boolean; subLaborCents?: Map<string, number> }) {
  const rows: NetRow[] = report.map(r => {
    const mySubs = subs.filter(s => s.projectId === r.id && s.status !== 'cancelled' && s.status !== 'draft' && s.status !== 'sent')
    const subsCents = period === 'all' ? mySubs.reduce((t, s) => t + s.priceCents, 0)
      : mySubs.flatMap(s => s.invoices).filter(i => i.status !== 'rejected' && inPeriod(i.issuedOn, period)).reduce((t, i) => t + i.amountCents, 0)
    const ok = addenda.filter(a => a.projectId === r.id && a.status === 'approved' && (period === 'all' || inPeriod(a.approvedAt, period)))
    const addendaRevenue = period === 'all' ? ok.reduce((t, a) => t + a.customerCents, 0) : 0 // month: addenda come in as invoices
    const addendaCostCents = ok.reduce((t, a) => t + a.costCents, 0)
    const revenueCents = (period === 'all' ? r.contractCents : r.invoicedCents) + addendaRevenue
    const crewCents = Math.max(0, r.laborCents - (opts.subLaborCents?.get(r.id) ?? 0))
    const profitCents = revenueCents - r.ownCostsCents - crewCents - subsCents - addendaCostCents
    return { id: r.id, name: r.name, revenueCents, materialsCents: r.ownCostsCents, crewCents, subsCents, addendaCostCents, profitCents,
      marginPct: revenueCents > 0 ? Math.round(profitCents / revenueCents * 1000) / 10 : null }
  })
  const sum = (k: keyof NetRow) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const months = period === 'all' ? (opts.firstMonth ? monthsBetween(opts.firstMonth, opts.today.slice(0, 7)) : 1) : 1
  const overheadsCents = settings.overheads.reduce((t, o) => t + o.cents, 0) * months
  const beforeTaxCents = sum('profitCents') - overheadsCents
  const taxPct = settings.taxPct ?? DEFAULT_TAX[settings.legalForm]
  const taxCents = taxPct !== null && beforeTaxCents > 0 ? Math.round(beforeTaxCents * taxPct / 100) : 0
  const gaps: Gap[] = []
  if (opts.noRateHours > 0) gaps.push('no_rate')
  if (taxPct === null) gaps.push('no_tax')
  if (!settings.overheads.length) gaps.push('no_overheads')
  if (addenda.some(a => a.status === 'approved' && !a.invoiced && a.customerCents > 0)) gaps.push('addenda_unbilled')
  if (subs.some(s => s.invoices.some(i => i.status === 'approved'))) gaps.push('subs_unpaid')
  if (opts.vatPayer) gaps.push('vat_payer')
  return {
    rows, months,
    total: { revenueCents: sum('revenueCents'), materialsCents: sum('materialsCents'), crewCents: sum('crewCents'), subsCents: sum('subsCents'), addendaCostCents: sum('addendaCostCents'),
      objectsProfitCents: sum('profitCents'), overheadsCents, beforeTaxCents, taxPct, taxCents, netCents: beforeTaxCents - taxCents },
    losing: rows.filter(r => r.profitCents < 0).map(r => r.name), gaps,
  }
}

export const GAP_TEXT: Record<Gap, [string, string]> = {
  no_rate: ['Є години без ставки — праця бригади занижена. Вкажіть ставки в «Бригаді».', 'Jsou hodiny bez sazby — práce je podhodnocena. Doplňte sazby v «Partě».'],
  no_tax: ['Не обрано форму компанії — податок не враховано. Оберіть нижче.', 'Nevybrána forma firmy — daň není započtena. Vyberte níže.'],
  no_overheads: ['Не внесено постійні витрати (бухгалтер, телефон, авто, страхування) — чистий дохід завищений.', 'Chybí fixní náklady (účetní, telefon, auto, pojištění) — čistý zisk je nadsazený.'],
  addenda_unbilled: ['Є погоджені додатки без рахунку замовнику — гроші можуть загубитися.', 'Jsou schválené dodatky bez faktury — peníze se mohou ztratit.'],
  subs_unpaid: ['Є підтверджені, але не оплачені фактури підрядників — це борг, його вже враховано у витратах.', 'Jsou schválené, nezaplacené faktury zhotovitelů — dluh, už je v nákladech.'],
  vat_payer: ['Ви платник ПДВ: усі суми тут без ПДВ. ПДВ з рахунків — не ваш дохід, його віддаєте державі.', 'Jste plátce DPH: částky jsou bez DPH. DPH z faktur není váš příjem.'],
}
