/* SUBCONTRACT-01: work for a result by an OSVČ subcontractor (smlouva o dílo). One source of truth for the rules:
   status moves (mirrored by the database triggers), money (price, advance, invoices, what is left), deadlines and the
   contract text. The contract is always Czech — it is a document for the subcontractor, whatever the screen language. */
export type ScStatus = 'draft' | 'sent' | 'agreed' | 'in_progress' | 'done' | 'cancelled'
export type MsStatus = 'planned' | 'submitted' | 'accepted' | 'rejected'
export type InvStatus = 'received' | 'approved' | 'paid' | 'rejected'
export type VatMode = 'unknown' | 'reverse_charge' | 'no_vat' | 'standard'
export type Subcontract = { id: string; project_id: string; member_id: string; title: string; scope_rows: string[]; price_cents: number; advance_cents: number
  vat_mode: VatMode; warranty_months: number; penalty_per_day_cents: number; status: ScStatus; agreed_at: string | null; done_at: string | null }
export type Milestone = { id: string; subcontract_id: string; position: number; title: string; due_date: string | null; price_cents: number; status: MsStatus; note: string | null; proposed_due?: string | null; proposed_reason?: string | null }
export type ScInvoice = { id: string; subcontract_id: string; milestone_id: string | null; kind: 'advance' | 'milestone' | 'final' | 'extra'; number: string | null
  amount_cents: number; issued_on: string | null; due_on: string | null; status: InvStatus; paid_at: string | null }

export const SC_MOVES: Record<ScStatus, ScStatus[]> = {
  draft: ['sent', 'cancelled'], sent: ['agreed', 'draft', 'cancelled'], agreed: ['in_progress', 'cancelled'],
  in_progress: ['done', 'cancelled'], done: ['in_progress'], cancelled: [],
}
export const MS_MOVES: Record<MsStatus, MsStatus[]> = { planned: ['submitted'], submitted: ['accepted', 'rejected'], rejected: ['submitted'], accepted: ['submitted'] }
export const INV_MOVES: Record<InvStatus, InvStatus[]> = { received: ['approved', 'rejected'], approved: ['paid', 'received'], rejected: ['received'], paid: [] }
export const canMove = <S extends string>(moves: Record<S, S[]>, from: S, to: S) => moves[from].includes(to)

/* What blocks «Погоджено» / «Завершено» — the same checks as the triggers, said before the owner presses. */
export function blockers(sc: Subcontract, ms: Milestone[], to: ScStatus): ('no_price' | 'no_milestones' | 'sum_mismatch' | 'no_dates' | 'open_milestones')[] {
  const out: ReturnType<typeof blockers> = []
  if (to === 'sent' || to === 'agreed') {
    if (sc.price_cents <= 0) out.push('no_price')
    if (!ms.length) out.push('no_milestones')
    else {
      if (ms.reduce((s, m) => s + m.price_cents, 0) !== sc.price_cents) out.push('sum_mismatch')
      if (ms.some(m => !m.due_date)) out.push('no_dates')
    }
  }
  if (to === 'done' && ms.some(m => m.status !== 'accepted')) out.push('open_milestones')
  return out
}

export function money(sc: Subcontract, inv: ScInvoice[]) {
  const live = inv.filter(i => i.status !== 'rejected')
  const invoiced = live.reduce((s, i) => s + i.amount_cents, 0)
  const paid = live.filter(i => i.status === 'paid').reduce((s, i) => s + i.amount_cents, 0)
  const toPay = live.filter(i => i.status === 'approved').reduce((s, i) => s + i.amount_cents, 0)
  const advancePaid = live.filter(i => i.kind === 'advance' && i.status === 'paid').reduce((s, i) => s + i.amount_cents, 0)
  return { price: sc.price_cents, invoiced, paid, toPay, left: Math.max(0, sc.price_cents - paid), advancePaid, overInvoiced: Math.max(0, invoiced - sc.price_cents) }
}
/* An invoice for a milestone can be approved only once that milestone is accepted (the advance — any time after agreement). */
export function invoiceCanApprove(i: ScInvoice, ms: Milestone[], sc: Subcontract): boolean {
  if (sc.status === 'draft' || sc.status === 'sent' || sc.status === 'cancelled') return false
  if (i.kind === 'advance') return true
  if (i.kind === 'milestone') return ms.some(m => m.id === i.milestone_id && m.status === 'accepted')
  if (i.kind === 'final') return ms.length > 0 && ms.every(m => m.status === 'accepted')
  return true
}
export const overdue = (m: Milestone, today: string) => !!m.due_date && m.due_date < today && m.status !== 'accepted'
export const daysLate = (m: Milestone, today: string) => !overdue(m, today) ? 0 : Math.round((Date.parse(today) - Date.parse(m.due_date!)) / 86400000)

/* Electrical rewiring of a 3+kk, the usual order of work. Shares of the price; the owner changes anything. */
export const ELECTRIC_3KK: { title: string; ua: string; share: number; days: number }[] = [
  { title: 'Demontáž staré elektroinstalace, drážky a krabice', ua: 'Демонтаж старої проводки, штроби й коробки', share: 0.2, days: 4 },
  { title: 'Nové rozvody (kabely) ve všech místnostech', ua: 'Нові кабелі в усіх кімнатах', share: 0.35, days: 6 },
  { title: 'Nový rozvaděč, jističe a proudové chrániče', ua: 'Новий щиток, автомати й ПЗВ', share: 0.2, days: 2 },
  { title: 'Kompletace: zásuvky, vypínače, svítidla', ua: 'Встановлення розеток, вимикачів, світильників', share: 0.25, days: 4 },
]
/* milestones are stored in Czech (they go into the contract); the Ukrainian screen shows the Ukrainian name */
export const msTitle = (title: string, ua: boolean) => (ua ? ELECTRIC_3KK.find(t => t.title === title)?.ua : undefined) ?? title
/* working days after `start` (Mon–Fri) */
export function addWorkdays(start: string, n: number): string {
  const d = new Date(start + 'T12:00:00Z'); let left = n
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) left-- }
  return d.toISOString().slice(0, 10)
}
export function planMilestones(priceCents: number, start: string): { title: string; due_date: string; price_cents: number; position: number }[] {
  let day = start, used = 0
  return ELECTRIC_3KK.map((t, i) => {
    day = addWorkdays(day, t.days)
    const last = i === ELECTRIC_3KK.length - 1, price = last ? priceCents - used : Math.round(priceCents * t.share / 100) * 100
    used += price
    return { title: t.title, due_date: day, price_cents: price, position: i }
  })
}

export const VAT_TEXT: Record<VatMode, [string, string]> = {
  unknown: ['Режим ПДВ не вибрано — уточніть у бухгалтера до першої фактури.', 'Režim DPH nevybrán — ověřte s účetní před první fakturou.'],
  reverse_charge: ['Обидва платники ПДВ: фактура без ПДВ, «přenesení daňové povinnosti», ПДВ нараховуєте ви.', 'Oba plátci DPH: faktura bez DPH v režimu přenesení daňové povinnosti, daň přiznáváte vy.'],
  no_vat: ['Підрядник не платник ПДВ: фактура без ПДВ.', 'Zhotovitel není plátce DPH: faktura bez DPH.'],
  standard: ['Фактура з ПДВ 21 %.', 'Faktura s DPH 21 %.'],
}
const INV_VAT_LINE: Record<VatMode, string> = {
  unknown: '', no_vat: 'Zhotovitel není plátcem DPH.', standard: 'Cena je uvedena bez DPH; DPH bude připočteno dle zákona.',
  reverse_charge: 'Daň odvede zákazník (přenesení daňové povinnosti dle § 92a ZDPH, CZ-CPA 43).',
}
const kc = (c: number) => (c / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).replace(/\s/g, '\u00a0') + '\u00a0Kč'
const czDay = (iso: string | null) => iso ? `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}. ${iso.slice(0, 4)}` : '—'

export type Party = { name: string; ico?: string | null; address?: string | null }
/* Smlouva o dílo — plain text the owner prints or sends; both sides sign. Not legal advice: a template to check. */
export function contractText(sc: Subcontract, ms: Milestone[], p: { objednatel: Party; zhotovitel: Party; object: string; address: string | null; scope: string[]; today: string }): string {
  const lines = [
    'SMLOUVA O DÍLO', '',
    `Objednatel: ${p.objednatel.name}${p.objednatel.ico ? ', IČO ' + p.objednatel.ico : ''}${p.objednatel.address ? ', ' + p.objednatel.address : ''}`,
    `Zhotovitel: ${p.zhotovitel.name}${p.zhotovitel.ico ? ', IČO ' + p.zhotovitel.ico : ', IČO ………'}${p.zhotovitel.address ? ', ' + p.zhotovitel.address : ''}`, '',
    '1. Předmět díla', `Zhotovitel provede na vlastní odpovědnost, vlastními nástroji a v čase, který si sám organizuje, dílo: ${sc.title}.`,
    `Místo plnění: ${p.object}${p.address ? ', ' + p.address : ''}.`, ...(p.scope.length ? ['Rozsah:', ...p.scope.map(s => '  – ' + s)] : []), '',
    '2. Cena a platby', `Cena díla: ${kc(sc.price_cents)} (pevná cena za celý rozsah).`,
    ...(sc.advance_cents > 0 ? [`Záloha: ${kc(sc.advance_cents)}, splatná po podpisu smlouvy na základě faktury zhotovitele.`] : []),
    'Zbytek ceny je splatný po převzetí jednotlivých etap, na základě faktury zhotovitele se splatností 14 dní.', ...(INV_VAT_LINE[sc.vat_mode] ? [INV_VAT_LINE[sc.vat_mode]] : []), '',
    '3. Etapy a termíny', ...ms.slice().sort((a, b) => a.position - b.position).map((m, i) => `  ${i + 1}. ${m.title} — do ${czDay(m.due_date)} — ${kc(m.price_cents)}`), '',
    '4. Převzetí', 'Každá etapa se předává zápisem (fotografie, soupis vad). Po dokončení díla zajistí objednatel výchozí revizi elektroinstalace; vady zjištěné revizí odstraní zhotovitel bez nároku na úhradu.', '',
    '5. Záruka a smluvní pokuta', `Záruka za jakost: ${sc.warranty_months} měsíců od převzetí díla.`,
    ...(sc.penalty_per_day_cents > 0 ? [`Za prodlení s termínem etapy z viny zhotovitele: ${kc(sc.penalty_per_day_cents)} za každý den.`] : []), '',
    '6. Ostatní', 'Zhotovitel není zaměstnancem objednatele; dílo může provést i prostřednictvím jiných osob a pracuje i pro další zákazníky.',
    'Vícepráce se sjednávají písemně předem (cena a termín).', '',
    `V Praze dne ${czDay(p.today)}`, '', 'Objednatel: ____________________        Zhotovitel: ____________________',
  ]
  return lines.join('\n')
}

/* § 74b ZDPH from 1. 1. 2027: a VAT payer who has not paid a supplier's invoice within 3 months after its due date
   must return the input VAT he deducted. Flag approved, unpaid subcontractor invoices that are close to / past it. */
export function unpaidVatRisk(inv: ScInvoice[], today: string): { id: string; days: number; past: boolean }[] {
  return inv.filter(i => i.status === 'approved' && i.due_on).map(i => {
    const d = new Date(i.due_on! + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 3)
    const days = Math.round((d.getTime() - Date.parse(today + 'T12:00:00Z')) / 86400000)
    return { id: i.id, days, past: days < 0 }
  }).filter(x => x.days <= 14)
}
