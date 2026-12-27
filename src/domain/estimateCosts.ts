/* What the customer agreed to — the price, the tax mode and every work line (name, quantity, unit, price, group) —
   vs. the owner's own costs (materials, transport, labour, other, per-work cost fields). After sending or approval only
   the customer part is frozen; the owner keeps entering costs. Mirrored on the server by public.estimate_customer_part. */
import type { WorkingEstimate } from '../features/estimates/types/index.ts'

const WORK_FIELDS = ['description', 'quantity', 'unit', 'rate', 'category'] as const
const s = (v: unknown) => typeof v === 'string' ? v : ''
export function customerPart(doc: WorkingEstimate) {
  return { contractPrice: s(doc.contractPrice), taxMode: s(doc.taxMode ?? ''),
    work: doc.rows.work.map((row) => WORK_FIELDS.map((k) => s((row as unknown as Record<string, unknown>)[k])).join('\u0001')) }
}
export function onlyCostsChanged(before: WorkingEstimate, after: WorkingEstimate): boolean { return JSON.stringify(customerPart(before)) === JSON.stringify(customerPart(after)) }
