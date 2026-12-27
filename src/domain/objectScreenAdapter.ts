/* OBJECT-PARITY-01 adapter: persisted WorkingEstimate + project brief  <->  object screen state.
   Pure. No new persisted fields: everything the preview needs that the database lacks stays at its
   neutral value (draft version, not started, no "no costs" confirmation, target 25 %). */
import type { CostSection, DraftRow, RowCosts, WorkingEstimate } from '../features/estimates/types/index.ts'
import { hundredths, materialReviewKey, newWorkRow } from '../features/estimates/utils/estimate.ts'
import { CATS, type CostKey, type CostRow, type Group, type ObjectState, type Payer, type Row } from './objectScreen.ts'

export type ProjectRecord = { id: string; name: string; customer_name: string | null }
export type BriefValues = { customer_contact: string; project_address: string; area_m2: string; rooms: string; material_purchasing_responsibility: string; delivery_responsibility: string; requested_start_date: string; requested_end_date: string; customer_budget: string; customer_budget_currency: string }

/* Brief edits: only the touched fields become a patch for the existing save_project_brief function.
   Phone and email share one stored field (customer_contact), joined by ", " and split back by splitContact. */
export type BriefDraft = Partial<Record<'customer' | 'phone' | 'email' | 'address' | 'area' | 'rooms' | 'purchase' | 'delivery' | 'start' | 'end' | 'budget', string>>
export function briefPatchFromDraft(current: { phone: string; email: string }, draft: BriefDraft, currencySet: boolean): Partial<BriefValues> {
  const patch: Partial<BriefValues> = {}
  if ('phone' in draft || 'email' in draft) patch.customer_contact = [(draft.phone ?? current.phone).trim(), (draft.email ?? current.email).trim()].filter(Boolean).join(', ')
  if ('address' in draft) patch.project_address = (draft.address ?? '').trim()
  if ('area' in draft) patch.area_m2 = (draft.area ?? '').trim()
  if ('rooms' in draft) patch.rooms = (draft.rooms ?? '').trim()
  if ('purchase' in draft) patch.material_purchasing_responsibility = draft.purchase === 'customer' ? 'замовник' : 'підрядник'
  if ('delivery' in draft) patch.delivery_responsibility = draft.delivery === 'customer' ? 'замовник' : draft.delivery === 'supplier' ? 'постачальник' : 'підрядник'
  if ('start' in draft) patch.requested_start_date = draft.start ?? ''
  if ('end' in draft) patch.requested_end_date = draft.end ?? ''
  if ('budget' in draft) {
    patch.customer_budget = (draft.budget ?? '').trim().replace(/\s/g, '').replace(',', '.')
    if (patch.customer_budget && !currencySet) patch.customer_budget_currency = 'CZK'
  }
  return patch
}

export const DEFAULT_TARGET = 25
export const COST_LABELS: Record<CostKey, string> = { materials: 'Додаткові матеріали', transport: 'Транспорт підрядника', labor: 'Праця', other: 'Інші витрати' }
const SECTION: Record<CostKey, CostSection> = { materials: 'materials', transport: 'transport', labor: 'labor', other: 'other' }
/* Per-work cost fields and forecast extras of the live document are shown as rows of the matching group. */
const ROW_COST: { key: keyof RowCosts; group: CostKey; label: string }[] = [
  { key: 'delivery', group: 'transport', label: 'доставка' },
  { key: 'labor', group: 'labor', label: 'праця' },
  { key: 'other', group: 'other', label: 'інші витрати' },
]
export const EXTRA_LABELS: Record<string, string> = { equipment: 'Обладнання', subcontracting: 'Субпідряд', overhead: 'Накладні витрати', reserve: 'Резерв ризику' }

export type CostOrigin = { kind: 'section'; section: CostSection; stableId: string } | { kind: 'rowCost'; stableId: string; key: keyof RowCosts } | { kind: 'extra'; key: string }
export type ScreenModel = { state: ObjectState; costOrigin: Record<string, CostOrigin>; legacyHidden: number; budgetCurrency: string }

const isItem = (row: DraftRow) => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM')
const sid = (row: DraftRow, section: CostSection) => row.stableId ?? `legacy:${section}:${row.id}`
export function halerText(value: bigint): string { return `${value / 100n}${value % 100n ? '.' + (value % 100n).toString().padStart(2, '0') : ''}` }
function payerOf(purchaser: string): Payer { return purchaser === 'client' ? 'customer' : 'we' }
function purchaserOf(payer: string): string { return payer === 'customer' ? 'client' : 'contractor' }
function amountOf(row: DraftRow, section: CostSection): string {
  if (section === 'transport' || section === 'other') return row.rate
  const rate = hundredths(row.rate), qty = hundredths(row.quantity)
  if (row.quantity.trim() === '' || row.quantity.trim() === '1') return row.rate
  if (rate === null || qty === null) return ''
  return halerText((qty * rate + 50n) / 100n)
}
function responsibility(value: string): string {
  const v = value.trim().toLowerCase()
  if (['we', 'contractor', 'підрядник', 'підрядник (ми)', 'dodavatel', 'zhotovitel'].includes(v)) return 'we'
  if (['customer', 'client', 'замовник', 'клієнт', 'zákazník', 'zakaznik'].includes(v)) return 'customer'
  if (['supplier', 'постачальник', 'dodavatel materiálu'].includes(v)) return 'supplier'
  return ''
}
export function splitContact(contact: string): { phone: string; email: string } {
  const email = /[^\s,;]+@[^\s,;]+/.exec(contact)?.[0] ?? ''
  const phone = contact.replace(email, '').replace(/^[\s,;]+|[\s,;]+$/g, '')
  return { phone, email }
}

/* Work rows grouped: a section row opens a group; without section rows imported rows are grouped by source group key. */
function workGroups(rows: DraftRow[]): { group: Group; sectionId: string | null }[] {
  const out: { group: Group; sectionId: string | null }[] = []
  const hasSections = rows.some(row => row.kind === 'section')
  let current: { group: Group; sectionId: string | null } | null = null
  let lastKey: string | undefined
  for (const row of rows) {
    if (row.kind === 'section') {
      current = { group: { id: sid(row, 'work'), name: row.description, rows: [] }, sectionId: sid(row, 'work') }
      out.push(current); continue
    }
    if (!isItem(row)) continue
    /* A row with an empty category (an empty A cell in the owner's sheet) stays in the group above it. */
    const key = row.source?.groupKey ?? (row.category || row.source?.category || lastKey || undefined)
    if (!current || (!hasSections && key !== lastKey && current.group.rows.length > 0)) {
      current = { group: { id: 'auto:' + (key ?? out.length), name: key ?? 'Роботи', rows: [] }, sectionId: null }
      out.push(current)
    }
    lastKey = key
    const raw = row.costs?.materials
    const amount = hundredths(raw ?? '')
    const mat = raw === undefined || raw === '' ? (row.materialPayer ? { amount: '', payer: payerOf(row.materialPayer === 'client' ? 'client' : 'contractor'), none: false } : undefined)
      : amount === 0n ? { amount: '', payer: '' as Payer, none: true }
      : { amount: raw, payer: row.materialPayer ? payerOf(row.materialPayer === 'client' ? 'client' : 'contractor') : '' as Payer, none: false }
    const r: Row = { id: sid(row, 'work'), name: row.description, qty: row.quantity, unit: row.unit, price: row.rate, ...(mat ? { mat } : {}) }
    current.group.rows.push(r)
  }
  return out
}

export function toScreenModel(doc: WorkingEstimate, project: ProjectRecord, brief: BriefValues | null): ScreenModel {
  const groups = workGroups(doc.rows.work).map(entry => entry.group)
  /* Materials in «Мої витрати» are the materials list (per-work materials cancelled 11 Dec). They need the duplicate check
     only when some work row still holds an old per-work material sum. */
  const workMaterials = doc.rows.work.some(row => Number(String(row.costs?.materials ?? '').replace(',', '.')) > 0 || (row.materialDetail?.items?.length ?? 0) > 0)
  const confirmed = !workMaterials || (typeof doc.materialsReview === 'string' && doc.materialsReview === materialReviewKey(doc.rows))
  const costOrigin: Record<string, CostOrigin> = {}
  const costs = Object.fromEntries(CATS.map(k => [k, { label: COST_LABELS[k], none: false, rows: [] as CostRow[] }])) as ObjectState['costs']
  for (const k of CATS) {
    const section = SECTION[k]
    for (const row of doc.rows[section]) {
      const id = sid(row, section)
      costOrigin[id] = { kind: 'section', section, stableId: id }
      costs[k].rows.push({ id, name: row.description, amount: amountOf(row, section), payer: payerOf(row.purchaser), ...(k === 'materials' && confirmed ? { checked: true } : {}) })
    }
  }
  for (const row of doc.rows.work.filter(isItem)) for (const { key, group, label } of ROW_COST) {
    const value = row.costs?.[key]
    if (value === undefined || value === '') continue
    const id = `rc:${sid(row, 'work')}:${key}`
    costOrigin[id] = { kind: 'rowCost', stableId: sid(row, 'work'), key }
    costs[group].rows.push({ id, name: `${row.description || 'без назви'}: ${label}`, amount: value, payer: 'we' })
  }
  const extra = doc.costForecast && typeof doc.costForecast === 'object' && !Array.isArray(doc.costForecast) ? doc.costForecast as Record<string, unknown> : {}
  for (const key of Object.keys(EXTRA_LABELS)) {
    const value = extra[key]
    if (typeof value !== 'string' || value === '') continue
    const id = `x:${key}`
    costOrigin[id] = { kind: 'extra', key }
    costs.other.rows.push({ id, name: EXTRA_LABELS[key], amount: value, payer: 'we' })
  }
  const contact = splitContact(brief?.customer_contact ?? '')
  const currency = brief?.customer_budget_currency ?? ''
  const state: ObjectState = {
    project: { name: project.name, customer: project.customer_name ?? '', phone: contact.phone, email: contact.email, address: brief?.project_address ?? '', area: brief?.area_m2 ?? '', rooms: brief?.rooms ?? '', purchase: responsibility(brief?.material_purchasing_responsibility ?? '') || 'we', delivery: responsibility(brief?.delivery_responsibility ?? '') || 'we', start: brief?.requested_start_date ?? '', end: brief?.requested_end_date ?? '', budget: currency === '' || currency === 'CZK' ? brief?.customer_budget ?? '' : '' },
    groups, costs, price: doc.contractPrice, target: DEFAULT_TARGET,
    version: { n: 1, status: 'draft', sentAt: null }, approved: false, started: false, inv: ['draft', 'draft', 'draft', 'draft'],
  }
  return { state, costOrigin, legacyHidden: doc.rows.work.filter(row => !isItem(row) && row.kind !== 'section').length, budgetCurrency: currency }
}

/* ---- edits: WorkingEstimate in, WorkingEstimate out ---- */
const nextNumericId = (doc: WorkingEstimate) => Math.max(-1, ...(['work', 'labor', 'materials', 'transport', 'other'] as CostSection[]).flatMap(section => doc.rows[section].map(row => row.id))) + 1
const withRows = (doc: WorkingEstimate, section: CostSection, rows: DraftRow[]): WorkingEstimate => ({ ...doc, rows: { ...doc.rows, [section]: rows } })
const mapWork = (doc: WorkingEstimate, id: string, fn: (row: DraftRow) => DraftRow) => withRows(doc, 'work', doc.rows.work.map(row => sid(row, 'work') === id ? fn(row) : row))

export function setWorkField(doc: WorkingEstimate, id: string, field: 'name' | 'qty' | 'unit' | 'price', value: string): WorkingEstimate {
  const key = ({ name: 'description', qty: 'quantity', unit: 'unit', price: 'rate' } as const)[field]
  return mapWork(doc, id, row => ({ ...row, [key]: value, ...(field === 'unit' && value === 'паушально' ? { quantity: '' } : {}) }))
}
export function setMaterial(doc: WorkingEstimate, id: string, field: 'amount' | 'payer', value: string, defaultPayer: string): WorkingEstimate {
  return mapWork(doc, id, row => {
    const costs = { ...row.costs }
    if (field === 'amount') {
      if (value === '') delete costs.materials; else costs.materials = value
      const updated: DraftRow = { ...row, costs }
      if (!row.materialPayer && value !== '') updated.materialPayer = defaultPayer === 'customer' ? 'client' : 'contractor'
      if (row.materialDetail) delete updated.materialDetail
      if (!Object.keys(costs).length) delete updated.costs
      return updated
    }
    return { ...row, materialPayer: value === 'customer' ? 'client' : 'contractor' }
  })
}
/* «Без матеріалів» is an explicit zero entered by the owner; «Змінити» clears it again. */
export function toggleNoMaterials(doc: WorkingEstimate, id: string): WorkingEstimate {
  return mapWork(doc, id, row => {
    const none = hundredths(row.costs?.materials ?? '') === 0n
    const costs = { ...row.costs }
    if (none) delete costs.materials; else costs.materials = '0'
    const updated: DraftRow = { ...row, costs }
    delete updated.materialDetail
    if (!Object.keys(costs).length) delete updated.costs
    return updated
  })
}
function groupEnd(doc: WorkingEstimate, groupId: string): number {
  const rows = doc.rows.work
  const start = rows.findIndex(row => row.kind === 'section' && sid(row, 'work') === groupId)
  if (start >= 0) { let end = start; for (let i = start + 1; i < rows.length && rows[i].kind !== 'section'; i++) end = i; return end }
  const group = workGroups(rows).find(entry => entry.group.id === groupId)
  const lastId = group?.group.rows.at(-1)?.id
  const index = lastId ? rows.findIndex(row => sid(row, 'work') === lastId) : -1
  return index >= 0 ? index : rows.length - 1
}
export function addWorkRow(doc: WorkingEstimate, groupId: string): { doc: WorkingEstimate; id: string } {
  const row = { ...newWorkRow(nextNumericId(doc)), unit: 'м²' }
  const at = groupEnd(doc, groupId) + 1
  const rows = [...doc.rows.work.slice(0, at), row, ...doc.rows.work.slice(at)]
  return { doc: withRows(doc, 'work', rows), id: row.stableId! }
}
export function removeWorkRow(doc: WorkingEstimate, id: string): { doc: WorkingEstimate; row: DraftRow | null; index: number } {
  const index = doc.rows.work.findIndex(row => sid(row, 'work') === id)
  if (index < 0) return { doc, row: null, index }
  return { doc: withRows(doc, 'work', doc.rows.work.filter((_, i) => i !== index)), row: doc.rows.work[index], index }
}
export function restoreRow(doc: WorkingEstimate, section: CostSection, row: DraftRow, index: number): WorkingEstimate {
  const rows = [...doc.rows[section]]; rows.splice(Math.min(index, rows.length), 0, row)
  return withRows(doc, section, rows)
}
export function addGroup(doc: WorkingEstimate, name = 'Нова група'): { doc: WorkingEstimate; id: string } {
  const row: DraftRow = { ...newWorkRow(nextNumericId(doc)), kind: 'section', description: name }
  return { doc: withRows(doc, 'work', [...doc.rows.work, row]), id: row.stableId! }
}
export function renameGroup(doc: WorkingEstimate, id: string, name: string): WorkingEstimate {
  return withRows(doc, 'work', doc.rows.work.map(row => row.kind === 'section' && sid(row, 'work') === id ? { ...row, description: name } : row))
}
export function removeEmptyGroup(doc: WorkingEstimate, id: string): WorkingEstimate {
  const index = doc.rows.work.findIndex(row => row.kind === 'section' && sid(row, 'work') === id)
  if (index < 0) return doc
  const next = doc.rows.work[index + 1]
  if (next && next.kind !== 'section') return doc
  return withRows(doc, 'work', doc.rows.work.filter((_, i) => i !== index))
}
export function startManual(doc: WorkingEstimate): { doc: WorkingEstimate; id: string } {
  const group = addGroup(doc, 'Роботи')
  return addWorkRow(group.doc, group.id)
}

export function addCost(doc: WorkingEstimate, k: CostKey): { doc: WorkingEstimate; id: string } {
  const section = SECTION[k]
  const row: DraftRow = { ...newWorkRow(nextNumericId(doc)), quantity: '1', unit: '', purchaser: 'contractor' }
  return { doc: withRows(doc, section, [...doc.rows[section], row]), id: row.stableId! }
}
export function setCost(doc: WorkingEstimate, origin: CostOrigin, field: 'name' | 'amount' | 'payer', value: string): WorkingEstimate {
  if (origin.kind === 'section') {
    return withRows(doc, origin.section, doc.rows[origin.section].map(row => {
      if (sid(row, origin.section) !== origin.stableId) return row
      if (field === 'name') return { ...row, description: value }
      if (field === 'payer') return { ...row, purchaser: purchaserOf(value) }
      return { ...row, rate: value, quantity: '1', purchaser: row.purchaser || 'contractor' }
    }))
  }
  if (field !== 'amount') return doc
  if (origin.kind === 'rowCost') return mapWork(doc, origin.stableId, row => ({ ...row, costs: { ...row.costs, [origin.key]: value } }))
  const extra = doc.costForecast && typeof doc.costForecast === 'object' && !Array.isArray(doc.costForecast) ? doc.costForecast as Record<string, string> : {}
  return { ...doc, costForecast: { ...extra, [origin.key]: value } }
}
export function removeCost(doc: WorkingEstimate, origin: CostOrigin): { doc: WorkingEstimate; undo: (current: WorkingEstimate) => WorkingEstimate } {
  if (origin.kind === 'section') {
    const index = doc.rows[origin.section].findIndex(row => sid(row, origin.section) === origin.stableId)
    const row = doc.rows[origin.section][index]
    return { doc: withRows(doc, origin.section, doc.rows[origin.section].filter((_, i) => i !== index)), undo: current => row ? restoreRow(current, origin.section, row, index) : current }
  }
  if (origin.kind === 'rowCost') {
    const previous = doc.rows.work.find(row => sid(row, 'work') === origin.stableId)?.costs?.[origin.key]
    const next = mapWork(doc, origin.stableId, row => { const costs = { ...row.costs }; delete costs[origin.key]; const updated: DraftRow = { ...row, costs }; if (!Object.keys(costs).length) delete updated.costs; return updated })
    return { doc: next, undo: current => previous === undefined ? current : mapWork(current, origin.stableId, row => ({ ...row, costs: { ...row.costs, [origin.key]: previous } })) }
  }
  const extra = { ...(doc.costForecast as Record<string, string> | undefined) }
  const previous = extra[origin.key]
  delete extra[origin.key]
  return { doc: { ...doc, costForecast: extra }, undo: current => ({ ...current, costForecast: { ...(current.costForecast as Record<string, string> | undefined), [origin.key]: previous } }) }
}
export function setPrice(doc: WorkingEstimate, value: string): WorkingEstimate { return { ...doc, contractPrice: value } }

/* UX-09: a material line computed by the calculator lands in "Мої витрати → Матеріали" as one row. */
export function addMaterialCost(doc: WorkingEstimate, name: string, amount: string, payer: string): WorkingEstimate {
  const row: DraftRow = { ...newWorkRow(nextNumericId(doc)), description: name, rate: amount, quantity: '1', unit: '', purchaser: purchaserOf(payer) }
  return withRows(doc, SECTION.materials, [...doc.rows[SECTION.materials], row])
}
