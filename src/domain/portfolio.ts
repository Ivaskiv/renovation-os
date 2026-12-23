/* Portfolio facts for the home page: one source for stage, contract price, attention items and today's crew.
   Pure functions only; the home page loads rows and renders what these return. */

export type EstimateStatus = 'draft' | 'sent' | 'approved' | 'rejected'
export type WorkStatus = 'not_started' | 'in_progress' | 'finished'
export type ProjectFacts = {
  id: string; name: string; customer: string | null; createdAt: string | null
  estimateStatus: EstimateStatus; estimateVersion: number; sentAt: string | null
  workStatus: WorkStatus; approvedCents: number | null; documentPrice: string | null
}
export type InvoiceFacts = { projectId: string; number: string; amountCents: number; status: 'issued' | 'paid' | 'cancelled'; dueOn: string | null; paidOn: string | null }
export type AssignmentFacts = { memberId: string; memberName: string; projectId: string }
export type Stage = 'draft' | 'sent' | 'rejected' | 'approved' | 'work' | 'done'
export type HomeFilter = 'active' | 'estimate' | 'all'

/* Contract price: the frozen approved price wins; otherwise the price typed in the working estimate. */
export function contractPriceCents(approvedCents: number | null | undefined, documentPrice: string | null | undefined): number | null {
  if (typeof approvedCents === 'number' && Number.isFinite(approvedCents) && approvedCents > 0) return Math.round(approvedCents)
  const text = String(documentPrice ?? '').replace(/\s|\u00a0/g, '').replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(text)) return null
  const cents = Math.round(Number(text) * 100)
  return cents > 0 ? cents : null
}

export function stageOf(p: Pick<ProjectFacts, 'estimateStatus' | 'workStatus'>): Stage {
  if (p.workStatus === 'finished') return 'done'
  if (p.workStatus === 'in_progress') return 'work'
  if (p.estimateStatus === 'approved') return 'approved'
  if (p.estimateStatus === 'sent') return 'sent'
  if (p.estimateStatus === 'rejected') return 'rejected'
  return 'draft'
}

export const STAGE_LABEL: Record<Stage, [string, string]> = {
  draft: ['Кошторис', 'Rozpočet'],
  sent: ['У замовника', 'U zákazníka'],
  rejected: ['Відхилено', 'Zamítnuto'],
  approved: ['Погоджено', 'Schváleno'],
  work: ['У роботі', 'Probíhá'],
  done: ['Завершено', 'Dokončeno'],
}
/* Lower rank = closer to money; used only as a tie-break after "newest first". */
const ESTIMATE_STAGES: Stage[] = ['draft', 'sent', 'rejected']

export function matchesFilter(stage: Stage, filter: HomeFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'estimate') return ESTIMATE_STAGES.includes(stage)
  return stage !== 'done'
}

/* Newest first: projects without a date keep their loader order at the end. */
export function newestFirst<T extends { createdAt: string | null }>(items: readonly T[]): T[] {
  return items.map((item, index) => ({ item, index })).sort((a, b) => {
    const x = a.item.createdAt ?? '', y = b.item.createdAt ?? ''
    if (x && y && x !== y) return x < y ? 1 : -1
    if (!x !== !y) return x ? -1 : 1
    return a.index - b.index
  }).map(entry => entry.item)
}

export function daysBetween(fromIso: string, today: string): number {
  const a = Date.parse(fromIso.slice(0, 10)), b = Date.parse(today.slice(0, 10))
  return Number.isFinite(a) && Number.isFinite(b) ? Math.floor((b - a) / 86_400_000) : 0
}

export type AttentionKind = 'rejected' | 'waiting' | 'start' | 'overdue' | 'noPrice'
export type Attention = { kind: AttentionKind; projectId: string; projectName: string; days?: number; invoice?: string; cents?: number }
const ATTENTION_ORDER: AttentionKind[] = ['overdue', 'rejected', 'start', 'waiting', 'noPrice']
export const WAITING_DAYS = 7

/* What the owner should act on, most urgent first. Each rule names one concrete next step. */
export function attentionItems(projects: readonly ProjectFacts[], invoices: readonly InvoiceFacts[], today: string): Attention[] {
  const names = new Map(projects.map(p => [p.id, p.name]))
  const out: Attention[] = []
  for (const inv of invoices) {
    if (inv.status === 'issued' && inv.dueOn && inv.dueOn < today && names.has(inv.projectId)) out.push({ kind: 'overdue', projectId: inv.projectId, projectName: names.get(inv.projectId) ?? '', invoice: inv.number, cents: inv.amountCents, days: daysBetween(inv.dueOn, today) })
  }
  for (const p of projects) {
    const stage = stageOf(p)
    if (stage === 'rejected') out.push({ kind: 'rejected', projectId: p.id, projectName: p.name })
    else if (stage === 'approved') out.push({ kind: 'start', projectId: p.id, projectName: p.name })
    else if (stage === 'sent' && p.sentAt && daysBetween(p.sentAt, today) >= WAITING_DAYS) out.push({ kind: 'waiting', projectId: p.id, projectName: p.name, days: daysBetween(p.sentAt, today) })
    else if (stage === 'draft' && contractPriceCents(p.approvedCents, p.documentPrice) === null) out.push({ kind: 'noPrice', projectId: p.id, projectName: p.name })
  }
  return out.sort((a, b) => ATTENTION_ORDER.indexOf(a.kind) - ATTENTION_ORDER.indexOf(b.kind))
}

export function attentionText(a: Attention, ua: boolean): string {
  switch (a.kind) {
    case 'overdue': return ua ? `Рахунок ${a.invoice} прострочено на ${a.days} дн.` : `Faktura ${a.invoice} je ${a.days} dní po splatnosti`
    case 'rejected': return ua ? 'Замовник відхилив кошторис — зробіть нову версію' : 'Zákazník rozpočet zamítl — připravte novou verzi'
    case 'start': return ua ? 'Кошторис погоджено — виставте аванс і почніть роботи' : 'Rozpočet schválen — vystavte zálohu a zahajte práce'
    case 'waiting': return ua ? `Кошторис у замовника ${a.days} дн. — нагадайте` : `Rozpočet je u zákazníka ${a.days} dní — připomeňte se`
    case 'noPrice': return ua ? 'Немає ціни договору — допишіть кошторис' : 'Chybí cena smlouvy — doplňte rozpočet'
  }
}

export type MoneySummary = { receivedCents: number; expectedCents: number; overdueCents: number; contractCents: number }
export function moneySummary(projects: readonly ProjectFacts[], invoices: readonly InvoiceFacts[], today: string): MoneySummary {
  const live = new Set(projects.map(p => p.id))
  let receivedCents = 0, expectedCents = 0, overdueCents = 0
  for (const inv of invoices) {
    if (!live.has(inv.projectId)) continue
    if (inv.status === 'paid') receivedCents += inv.amountCents
    if (inv.status === 'issued') { expectedCents += inv.amountCents; if (inv.dueOn && inv.dueOn < today) overdueCents += inv.amountCents }
  }
  const contractCents = projects.filter(p => { const s = stageOf(p); return s === 'approved' || s === 'work' }).reduce((sum, p) => sum + (contractPriceCents(p.approvedCents, p.documentPrice) ?? 0), 0)
  return { receivedCents, expectedCents, overdueCents, contractCents }
}

export type TodaySite = { projectId: string; projectName: string; people: string[] }
export function todaySites(assignments: readonly AssignmentFacts[], projects: readonly Pick<ProjectFacts, 'id' | 'name'>[]): TodaySite[] {
  const names = new Map(projects.map(p => [p.id, p.name]))
  const sites = new Map<string, TodaySite>()
  for (const a of assignments) {
    if (!names.has(a.projectId)) continue
    const site = sites.get(a.projectId) ?? { projectId: a.projectId, projectName: names.get(a.projectId) ?? '', people: [] }
    if (!site.people.includes(a.memberName)) site.people.push(a.memberName)
    sites.set(a.projectId, site)
  }
  return [...sites.values()].sort((a, b) => b.people.length - a.people.length || a.projectName.localeCompare(b.projectName))
}

/* Whole crowns for dense lists ("44 500 Kč"); the object screen keeps hundredths. */
export function crowns(cents: number): string {
  return Math.round(cents / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 0 }) + '\u00a0Kč'
}
