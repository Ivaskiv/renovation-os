/* Předávací protokol (sidebar «Приймання та акти»): which works are handed over, defects (vady a nedodělky),
   and whether the final invoice may go out. The table project_handovers keeps the protocols; this file holds the rules. */
import type { WorkingEstimate } from '../features/estimates/types'

export type HandoverWork = { name: string; qty: string; unit: string; group: string }
export type Defect = { id: string; text: string; due_on: string | null; fixed_on: string | null; by?: 'customer' }
export type Handover = {
  id: string; project_id: string; number: number; kind: 'partial' | 'final'; status: 'draft' | 'signed'
  handed_on: string; works: HandoverWork[]; defects: Defect[]; note: string
  signed_on: string | null; signed_by: string | null; signed_via: 'paper' | 'portal' | null
  sent_at?: string | null
}
export type HandoverState = 'none' | 'draft' | 'defects' | 'accepted'

/* Works of the estimate as the protocol lists them: real items only, with their section as group. */
export function handoverWorks(doc: WorkingEstimate): HandoverWork[] {
  const out: HandoverWork[] = []
  let group = ''
  for (const row of doc.rows.work) {
    const kind = row.kind ?? 'item'
    if (kind === 'section') { group = row.description.trim(); continue }
    if (kind !== 'item' || !row.description.trim()) continue
    out.push({ name: row.description.trim(), qty: String(row.quantity ?? '').trim(), unit: String(row.unit ?? '').trim(), group: row.category?.trim() || group })
  }
  return out.slice(0, 500)
}

export const openDefects = (h: Pick<Handover, 'defects'>) => h.defects.filter(d => !d.fixed_on)

/* One word for the object: no protocol, a draft, signed with open defects, or accepted clean. */
export function handoverState(list: Handover[]): HandoverState {
  const finals = list.filter(h => h.kind === 'final')
  const signed = finals.filter(h => h.status === 'signed')
  if (signed.length) return signed.some(h => openDefects(h).length) ? 'defects' : 'accepted'
  return list.length ? 'draft' : 'none'
}

/* The final invoice waits for a signed final protocol. Open defects do not block it (common Czech practice:
   accepted "s výhradami"), but the owner is told how many remain. */
export function finalInvoiceReady(list: Handover[]): { ready: boolean; openDefects: number } {
  const signed = list.filter(h => h.kind === 'final' && h.status === 'signed')
  return { ready: signed.length > 0, openDefects: signed.reduce((s, h) => s + openDefects(h).length, 0) }
}

export const nextNumber = (list: Pick<Handover, 'number'>[]) => list.reduce((m, h) => Math.max(m, h.number), 0) + 1

export function newDefect(text: string, due: string | null, id = Math.random().toString(36).slice(2, 10)): Defect {
  return { id, text: text.trim().replace(/\s+/g, ' ').slice(0, 300), due_on: due || null, fixed_on: null }
}

/* Days past the agreed fix date for open defects (0 when none or not late). */
export function lateDefects(h: Pick<Handover, 'defects'>, today: string): number {
  return openDefects(h).filter(d => d.due_on && d.due_on < today).length
}
