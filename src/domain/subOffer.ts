/* SUB-OFFER-01: the subcontractor's scope — his lines and prices — and where the offer stands. Pure, tested in Node. */
export type ScLine = { id: string; subcontract_id: string; position: number; description: string; quantity: number; unit: string; rate_cents: number; source_row: string | null; removed: boolean }
export type ScChange = { id: string; subcontract_id: string; line_id: string | null; kind: 'add' | 'change' | 'remove'; proposed_by: 'owner' | 'sub'; description: string | null
  quantity: number | null; unit: string | null; rate_cents: number | null; note: string | null; status: 'pending' | 'accepted' | 'rejected'; to_customer: boolean; created_at: string }
export type OfferStage = 'draft' | 'offered' | 'stale' | 'interested' | 'visit' | 'visit_ok' | 'negotiating' | 'declined' | 'agreed'
type Sc = { status: string; offer_state: string | null; offer_sent_at: string | null; visit_on: string | null; visit_confirmed: boolean }

export const STALE_HOURS = 48
export function offerStage(sc: Sc, now = Date.now()): OfferStage {
  if (sc.status === 'draft') return 'draft'
  if (sc.status !== 'sent') return 'agreed'
  if (sc.offer_state === 'declined') return 'declined'
  if (sc.offer_state === 'negotiating') return 'negotiating'
  if (sc.visit_on) return sc.visit_confirmed ? 'visit_ok' : 'visit'
  if (sc.offer_state === 'interested') return 'interested'
  if (sc.offer_sent_at && now - Date.parse(sc.offer_sent_at) > STALE_HOURS * 3600000) return 'stale'
  return 'offered'
}

type WorkRow = { stableId?: string; description?: string; quantity?: string; rate?: string; unit?: string }
const n = (v: string | undefined) => Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0
/* Customer's estimate rows → the subcontractor's lines at «his» price: the customer's rate × share (e.g. 0.7), whole crowns.
   A lump row (no quantity) becomes 1 × its price. */
export function linesFromEstimate(rows: WorkRow[], share: number): Omit<ScLine, 'id' | 'subcontract_id' | 'removed'>[] {
  return rows.filter(r => String(r.description ?? '').trim()).map((r, i) => {
    const qty = r.quantity && n(r.quantity) > 0 ? n(r.quantity) : 1, unit = r.quantity && n(r.quantity) > 0 ? (r.unit || 'шт') : 'паушально'
    return { position: i + 1, description: String(r.description).trim().slice(0, 200), quantity: Math.round(qty * 100) / 100, unit: unit.slice(0, 20), rate_cents: Math.round(n(r.rate) * share) * 100, source_row: r.stableId ?? null }
  })
}
export const linesTotal = (lines: { quantity: number; rate_cents: number }[]) => lines.reduce((s, l) => s + Math.round(l.quantity * l.rate_cents), 0)

/* SUB-LABOR: an agreed subcontract is the labour cost of the object. It lives in the owner's costs («Праця») as one row
   per subcontract (stableId sc:<id>), kept equal to the subcontract price; nothing changes when it is already equal. */
type LaborRow = { id: number; kind: string; rate: string; unit: string; quantity: string; stableId?: string; purchaser: string; description: string }
type DocLike = { rows: { labor: LaborRow[]; [k: string]: unknown[] } }
export function withSubcontractLabor<D extends DocLike>(doc: D, subs: { id: string; title: string; who: string; price_cents: number }[]): D {
  let labor = doc.rows.labor, changed = false
  const all = Object.values(doc.rows).flat() as { id?: number }[]
  let next = Math.max(0, ...all.map(r => Number(r.id) || 0)) + 1
  for (const s of subs) {
    const key = 'sc:' + s.id, rate = String(Math.round(s.price_cents) / 100), description = `🔧 OSVČ ${s.who} — ${s.title}`.slice(0, 200)
    const i = labor.findIndex(r => r.stableId === key)
    if (i < 0) { labor = [...labor, { id: next++, kind: 'item', rate, unit: '', quantity: '1', stableId: key, purchaser: 'contractor', description }]; changed = true }
    else if (labor[i].rate !== rate) { labor = labor.map((r, j) => j === i ? { ...r, rate } : r); changed = true }
  }
  return changed ? { ...doc, rows: { ...doc.rows, labor } } : doc
}
