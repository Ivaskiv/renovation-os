import type { CostSection, DraftRow, EstimateTaxMode, Language, MaterialDetail, RowCosts, WorkingEstimate } from '../types/index.ts'

export const costSections: CostSection[] = ['work', 'labor', 'materials', 'transport', 'other']
export function emptyEstimate(source: unknown = null): WorkingEstimate {
  return { version: 1, source, contractPrice: '', rows: { work: [], labor: [], materials: [], transport: [], other: [] } }
}
// Recover only explicit keys from the canonical immutable source snapshot, including older saved estimates.
function sourceGroupKeys(payload: unknown): Map<number, string> {
  const result = new Map<number, string>()
  if (!payload || typeof payload !== 'object' || !('preview' in payload) || !payload.preview || typeof payload.preview !== 'object' || !('kind' in payload.preview) || payload.preview.kind !== 'canonical' || !('rows' in payload) || !Array.isArray(payload.rows)) return result
  const entries = payload.rows.filter((row: unknown) => row && typeof row === 'object' && 'sheet' in row && row.sheet === 'Items' && 'row_number' in row && Number.isSafeInteger(row.row_number) && 'values' in row && Array.isArray(row.values)) as { row_number: number; values: unknown[] }[]
  const headers = entries.filter(row => row.row_number === 1)
  if (headers.length !== 1) return result
  const columns = headers[0].values.map(value => typeof value === 'string' ? value.trim() : '')
  const index = columns.indexOf('group_key')
  if (index < 0 || columns.lastIndexOf('group_key') !== index) return result
  const seen = new Set<number>(), duplicates = new Set<number>()
  for (const row of entries) {
    if (seen.has(row.row_number)) duplicates.add(row.row_number)
    seen.add(row.row_number)
    const value = row.values[index]
    if (row.row_number > 1 && typeof value === 'string' && value.trim()) result.set(row.row_number, value.trim())
  }
  for (const row of duplicates) result.delete(row)
  return result
}
export function initialEstimate(payload: unknown, sheetName: string): WorkingEstimate {
  const result = emptyEstimate(payload)
  if (!payload || typeof payload !== 'object' || !('preview' in payload) || !('rows' in payload) || !Array.isArray(payload.rows)) throw new Error('Invalid import snapshot')
  const preview = payload.preview
  if (!preview || typeof preview !== 'object' || !('rows' in preview) || !Array.isArray(preview.rows) || preview.rows.length === 0 || !('kind' in preview) || (preview.kind !== 'legacy' && preview.kind !== 'canonical')) throw new Error('Invalid import preview')
  const sourceSheet = preview.kind === 'canonical' ? 'Items' : sheetName
  const sourceRows = payload.rows as unknown[]
  result.rows.work = preview.rows.map((value: unknown, index: number) => {
    if (!value || typeof value !== 'object' || !('number' in value) || !Number.isInteger(value.number) || !('type' in value) || typeof value.type !== 'string' || !('description' in value) || typeof value.description !== 'string' || !('quantity' in value) || typeof value.quantity !== 'string' || !('unit' in value) || typeof value.unit !== 'string' || !('price' in value) || typeof value.price !== 'string') throw new Error('Invalid imported row')
    const original = sourceRows.find(row => row && typeof row === 'object' && 'sheet' in row && row.sheet === sourceSheet && 'row_number' in row && row.row_number === value.number)
    if (!original || typeof original !== 'object' || !('values' in original) || !Array.isArray(original.values)) throw new Error('Missing source row')
    return { id: index, description: preview.kind === 'legacy' ? String(original.values[1] ?? '') : value.description, quantity: value.quantity, unit: value.unit, rate: value.price, purchaser: '', source: { sheet: sourceSheet, row: value.number as number, type: value.type, category: preview.kind === 'legacy' ? String(original.values[0] ?? '') : '', total: 'total' in value && typeof value.total === 'string' ? value.total : '', ...(preview.kind === 'canonical' && 'groupKey' in value && typeof value.groupKey === 'string' && value.groupKey ? { groupKey: value.groupKey } : {}) } }
  })
  return normalizeWorkingEstimate(result)
}
export function validWorkingEstimate(value: unknown): value is WorkingEstimate {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('contractPrice' in value) || typeof value.contractPrice !== 'string' || !('rows' in value) || !value.rows || typeof value.rows !== 'object') return false
  if ('materialsReview' in value && typeof value.materialsReview !== 'string') return false
  if ('costReviews' in value && (!value.costReviews || typeof value.costReviews !== 'object' || Array.isArray(value.costReviews) || !Object.entries(value.costReviews).every(([key, review]) => ['transport', 'labor', 'other'].includes(key) && typeof review === 'string'))) return false
  if ('taxMode' in value && value.taxMode !== null && value.taxMode !== 'STANDARD_12' && value.taxMode !== 'STANDARD_21' && value.taxMode !== 'NON_PAYER' && value.taxMode !== 'REVERSE_CHARGE') return false
  const columns = new Set<string>()
  if ('customColumns' in value) {
    if (!Array.isArray(value.customColumns)) return false
    for (const column of value.customColumns) {
      if (!column || typeof column !== 'object' || typeof column.id !== 'string' || !column.id.trim() || columns.has(column.id) || typeof column.name !== 'string') return false
      columns.add(column.id)
    }
  }
  const stableIds = new Set<string>()
  const rows = value.rows as Record<string, unknown>
  return costSections.every(section => {
    if (!Array.isArray(rows[section])) return false
    const ids = new Set<number>()
    return (rows[section] as unknown[]).every(row => {
      if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || ids.has(row.id) || !['description', 'quantity', 'unit', 'rate', 'purchaser'].every(field => typeof (row as Record<string, unknown>)[field] === 'string')) return false
      ids.add(row.id)
      const stableId = 'stableId' in row ? row.stableId : `legacy:${section}:${row.id}`
      if (typeof stableId !== 'string' || !stableId.trim() || stableIds.has(stableId)) return false
      stableIds.add(stableId)
      if ('materialDetail' in row && (!row.materialDetail || typeof row.materialDetail !== 'object' || !('waste' in row.materialDetail) || typeof row.materialDetail.waste !== 'string' || ('manual' in row.materialDetail && typeof row.materialDetail.manual !== 'string') || !('items' in row.materialDetail) || !Array.isArray(row.materialDetail.items) || !row.materialDetail.items.every((item: unknown) => !!item && typeof item === 'object' && ['name', 'quantity', 'unit', 'price'].every(key => typeof (item as Record<string, unknown>)[key] === 'string')))) return false
      if ('materialPayer' in row && row.materialPayer !== 'contractor' && row.materialPayer !== 'client') return false
      if ('catalogItemId' in row && row.catalogItemId !== undefined && (typeof row.catalogItemId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.catalogItemId))) return false
      if ('category' in row && typeof row.category !== 'string') return false
      if ('kind' in row && (typeof row.kind !== 'string' || !['item', 'section', 'subtotal', 'total', 'note', 'unresolved'].includes(row.kind))) return false
      if ('costs' in row && (!row.costs || typeof row.costs !== 'object' || Array.isArray(row.costs) || !Object.entries(row.costs).every(([key, amount]) => ['materials', 'delivery', 'labor', 'other'].includes(key) && typeof amount === 'string'))) return false
      if ('customValues' in row && (!row.customValues || typeof row.customValues !== 'object' || Array.isArray(row.customValues) || !Object.entries(row.customValues).every(([key, cell]) => columns.has(key) && typeof cell === 'string'))) return false
      if (!('source' in row)) return true
      const source = row.source
      return !!source && typeof source === 'object' && 'sheet' in source && typeof source.sheet === 'string' && 'row' in source && typeof source.row === 'number' && Number.isSafeInteger(source.row) && source.row > 0 && 'type' in source && typeof source.type === 'string' && 'category' in source && typeof source.category === 'string' && 'total' in source && typeof source.total === 'string' && (!('groupKey' in source) || typeof source.groupKey === 'string')
    })
  })
}
export function normalizeWorkingEstimate(value: unknown): WorkingEstimate {
  if (!validWorkingEstimate(value)) throw new Error('Invalid working estimate')
  const groupKeys = sourceGroupKeys(value.source)
  const rows = Object.fromEntries(costSections.map(section => [section, value.rows[section].map(row => {
    const sourceKind = row.source?.type
    const kind = row.kind ?? (!sourceKind || sourceKind === 'ITEM' ? 'item' : sourceKind === 'SUBTOTAL' ? 'subtotal' : sourceKind === 'TOTAL' ? 'total' : sourceKind === 'NOTE' ? 'note' : 'unresolved')
    const key = section === 'work' && row.source?.sheet === 'Items' && row.source.groupKey === undefined ? groupKeys.get(row.source.row) : undefined
    return { ...row, ...(key && row.source ? { source: { ...row.source, groupKey: key } } : {}), stableId: row.stableId ?? `legacy:${section}:${row.id}`, kind }
  })])) as Record<CostSection, DraftRow[]>
  return { ...value, rows, customColumns: value.customColumns?.map(column => ({ ...column })) ?? [] }
}
export type SelectableWorkItem = { id: string; description: string; unit?: string; context?: string; source?: string }
const workTextIdentity = (value: string) => value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
export function searchWorkCatalog(query: string, items: readonly SelectableWorkItem[]): SelectableWorkItem[] {
  const normalized = workTextIdentity(query)
  return items.filter(item => workTextIdentity(item.description).includes(normalized))
}
export function newWorkRow(id: number, item?: { description: string; unit?: string }): DraftRow {
  return { id, stableId: `row:${crypto.randomUUID()}`, kind: 'item', description: item?.description ?? '', quantity: '', unit: item?.unit ?? '', rate: '', purchaser: '' }
}
export function appendDraftRow(rows: DraftRow[], id: number, item?: { description: string; unit?: string }): DraftRow[] {
  return [...rows, newWorkRow(id, item)]
}
export function applySection(rows: DraftRow[], id: number, name: string, create: boolean): DraftRow[] {
  const description = name.trim()
  if (!description) return rows
  return create ? [...rows, { ...newWorkRow(id), kind: 'section', description }] : rows.map(row => row.id === id && row.kind === 'section' && !row.source ? { ...row, description } : row)
}
export function insertWorkAfter(rows: DraftRow[], row: DraftRow, afterId: number | null): DraftRow[] {
  const index = afterId === null ? -1 : rows.findIndex(item => item.id === afterId)
  if (index < 0) return [...rows, row]
  return [...rows.slice(0, index + 1), row, ...rows.slice(index + 1)]
}
export function selectWorkItem(rows: DraftRow[], id: number, item: SelectableWorkItem): DraftRow[] {
  return rows.map(row => row.id === id ? { ...row, catalogItemId: item.id, description: item.description, unit: row.unit.trim() ? row.unit : item.unit ?? '' } : row)
}

// Values accept at most two decimal places; each line is rounded once to haléře.
export function hundredths(value: string): bigint | null {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0')) : null
}
export function money(value: bigint): string {
  const absolute = value < 0n ? -value : value
  return `${value < 0n ? '−' : ''}${new Intl.NumberFormat('cs-CZ').format(absolute / 100n)},${(absolute % 100n).toString().padStart(2, '0')} Kč`
}
export function rowTotal(row: DraftRow, section: CostSection): bigint | null {
  const rate = hundredths(row.rate)
  if (!row.description.trim() || rate === null || (section === 'work' && !row.unit.trim()) || (section === 'materials' && !row.purchaser)) return null
  if (section === 'transport' || section === 'other') return rate
  const quantity = hundredths(row.quantity)
  return quantity === null ? null : (quantity * rate + 50n) / 100n
}

export function sectionSum(rows: DraftRow[], section: CostSection, contractorOnly = false): bigint | null {
  if (section === 'work') rows = rows.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  if (rows.length === 0) return null
  const values = rows.map(row => rowTotal(row, section))
  if (values.some(value => value === null)) return null
  return values.reduce<bigint>((total, value, index) => total + (contractorOnly && rows[index].purchaser !== 'contractor' ? 0n : value ?? 0n), 0n)
}
// Tax applies to the same billable estimate items as the invoice subtotal.
export function estimateTax(base: bigint | null, mode: EstimateTaxMode | null): bigint | null {
  if (base === null || (mode !== 'STANDARD_12' && mode !== 'STANDARD_21')) return null
  return (base * (mode === 'STANDARD_12' ? 12n : 21n) + 50n) / 100n
}
export function forecastCost(rows: Record<CostSection, DraftRow[]>): bigint | null {
  const sections: CostSection[] = ['labor', 'materials', 'transport', 'other']
  if (!sections.some(section => rows[section].length > 0) || sections.some(section => rows[section].length > 0 && sectionSum(rows[section], section) === null)) return null
  return sections.reduce((total, section) => total + (sectionSum(rows[section], section, section === 'materials') ?? 0n), 0n)
}
// The additional forecast amounts are explicitly entered; blanks are unknown, not zero.
// Confirmation is bound to the exact material amounts, payer choices and additional rows.
export function materialReviewKey(rows: Record<CostSection, DraftRow[]>): string {
  return JSON.stringify([rows.work.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM')).map(row => [row.stableId ?? row.id, row.costs?.materials ?? '', row.materialPayer ?? '']), rows.materials.map(row => [row.stableId ?? row.id, row.description, row.quantity, row.rate, row.purchaser])])
}
export function materialCostStatus(rows: Record<CostSection, DraftRow[]>, review?: unknown) {
  const work = rows.work.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  let entered = 0n, enteredCount = 0, contractor = 0n, unknown = work.length === 0
  for (const row of work) {
    const amount = hundredths(row.costs?.materials ?? '')
    if (amount !== null) { entered += amount; enteredCount++ }
    if (!row.materialPayer || amount === null) unknown = true
    if (row.materialPayer === 'contractor' && amount !== null) contractor += amount
  }
  const additional = rows.materials.some(row => row.purchaser !== 'contractor' && row.purchaser !== 'client') ? null : sectionSum(rows.materials, 'materials', true)
  const reviewNeeded = rows.materials.length > 0 && work.length > 0 && review !== materialReviewKey(rows)
  const total = unknown || additional === null || reviewNeeded ? null : contractor + additional
  return { entered: enteredCount ? entered : null, contractor, unknown, reviewNeeded, additional, total }
}
export type WorkCostSection = 'transport' | 'labor' | 'other'
const workCostKey = { transport: 'delivery', labor: 'labor', other: 'other' } as const
const forecastSections: WorkCostSection[] = ['transport', 'labor', 'other']
export function workCostReviewKey(rows: Record<CostSection, DraftRow[]>, section: WorkCostSection): string {
  const work = rows.work.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  return JSON.stringify([work.map(row => [row.stableId ?? row.id, row.costs?.[workCostKey[section]] ?? '']), rows[section].map(row => [row.stableId ?? row.id, row.description, row.quantity, row.rate])])
}
export function workCostStatus(rows: Record<CostSection, DraftRow[]>, section: WorkCostSection, review?: unknown) {
  const work = rows.work.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  const values = work.map(row => hundredths(row.costs?.[workCostKey[section]] ?? ''))
  const entered = values.filter((value): value is bigint => value !== null)
  const unknown = work.length === 0 || entered.length !== work.length
  const additional = sectionSum(rows[section], section)
  const reviewNeeded = rows[section].length > 0 && entered.some(value => value > 0n) && (additional === null || additional > 0n) && review !== workCostReviewKey(rows, section)
  const total = unknown || additional === null || reviewNeeded ? null : entered.reduce((sum, value) => sum + value, additional)
  return { entered: entered.length ? entered.reduce((sum, value) => sum + value, 0n) : null, unknown, additional, reviewNeeded, total }
}
export function projectForecast(rows: Record<CostSection, DraftRow[]>, extra: Record<string, string>, review?: unknown, costReviews?: unknown): bigint | null {
  const reviews = costReviews && typeof costReviews === 'object' && !Array.isArray(costReviews) ? costReviews as Record<string, unknown> : {}
  const sections = forecastSections.map(section => workCostStatus(rows, section, reviews[section]).total)
  if (sections.some(value => value === null)) return null
  const materials = materialCostStatus(rows, review).total
  const additions = ['equipment', 'subcontracting', 'overhead', 'reserve'].map(key => hundredths(extra[key] ?? ''))
  if (materials === null || additions.some(value => value === null)) return null
  const base = sections.reduce<bigint>((sum, value) => sum + value!, materials)
  return additions.reduce<bigint>((sum, value) => sum + (value ?? 0n), base)
}
export type AnalysisFinancialSnapshot = { work: bigint | null; budget: bigint | null; currency: string; difference: bigint | null; contractPrice: bigint | null; cost: bigint | null; profit: bigint | null; missing: string[] }
export function analysisFinancialSnapshot(doc: WorkingEstimate, budget?: { amount: string; currency: string } | null): AnalysisFinancialSnapshot {
  const work = sectionSum(doc.rows.work, 'work')
  const currency = budget?.currency ?? ''
  const budgetAmount = hundredths(budget?.amount ?? '')
  const price = hundredths(doc.contractPrice)
  const raw = doc.costForecast
  const extra: Record<string, string> = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {}
  const materialStatus = materialCostStatus(doc.rows, doc.materialsReview)
  const forecast = projectForecast(doc.rows, extra, doc.materialsReview, doc.costReviews)
  const missing: string[] = []
  if (price === null) missing.push('contractPrice')
  if (forecast === null) {
    if (materialStatus.unknown || materialStatus.additional === null) missing.push('materials')
    if (materialStatus.reviewNeeded) missing.push('materialsReview')
    const reviews = doc.costReviews && typeof doc.costReviews === 'object' && !Array.isArray(doc.costReviews) ? doc.costReviews as Record<string, unknown> : {}
    for (const section of forecastSections) {
      const status = workCostStatus(doc.rows, section, reviews[section])
      if (status.unknown || status.additional === null) missing.push(section)
      if (status.reviewNeeded) missing.push(`${section}Review`)
    }
    for (const key of ['equipment', 'subcontracting', 'overhead', 'reserve']) if (hundredths(extra[key] ?? '') === null) missing.push(key)
  }
  return { work, budget: budgetAmount, currency, difference: currency === 'CZK' && budgetAmount !== null && work !== null ? budgetAmount - work : null, contractPrice: price, cost: forecast, profit: expectedProfit(price, forecast), missing }
}
export function expectedProfit(price: bigint | null, cost: bigint | null): bigint | null {
  return price === null || cost === null ? null : price - cost
}
export function margin(profit: bigint, price: bigint): string | null {
  if (price === 0n) return null
  const magnitude = profit < 0n ? -profit : profit
  const basisPoints = (magnitude * 10000n + price / 2n) / price
  return `${profit < 0n && basisPoints !== 0n ? '−' : ''}${new Intl.NumberFormat('cs-CZ').format(basisPoints / 100n)},${(basisPoints % 100n).toString().padStart(2, '0')} %`
}

// Imported descriptions have no verified language or translation metadata.
export function workNameNeedsTranslation(row: DraftRow, language: Language): boolean {
  return language === 'ua' && !!row.source && row.source.type === 'ITEM' && !!row.description.trim()
}

export const linkedCostKeys = ['materials', 'delivery', 'labor', 'other'] as const
export function updateRowCost(rows: DraftRow[], id: number, key: keyof RowCosts, value: string): DraftRow[] {
  return rows.map(row => row.id === id ? { ...row, costs: { ...row.costs, [key]: value } } : row)
}
export function linkedRowCost(row: DraftRow): bigint | null {
  if ((row.kind && row.kind !== 'item') || (row.source && row.source.type !== 'ITEM')) return null
  const values = linkedCostKeys.map(key => hundredths(row.costs?.[key] ?? ''))
  if (values.some(value => value === null) || (row.materialPayer !== 'contractor' && row.materialPayer !== 'client')) return null
  return values.reduce<bigint>((sum, value, index) => sum + (index === 0 && row.materialPayer === 'client' ? 0n : value!), 0n)
}

// Require complete inputs and an exact number of haléře; never round or infer missing prices.
export function materialsTotal(detail: MaterialDetail): bigint | null {
  const waste = hundredths(detail.waste)
  if (!detail.items.length || waste === null) return null
  let products = 0n
  for (const item of detail.items) {
    const quantity = hundredths(item.quantity), price = hundredths(item.price)
    if (!item.name.trim() || !item.unit.trim() || quantity === null || price === null) return null
    products += quantity * price
  }
  const numerator = products * (10000n + waste)
  return numerator % 1000000n === 0n && numerator / 1000000n <= 99999999999n ? numerator / 1000000n : null
}
export function applyMaterials(rows: DraftRow[], id: number, detail: MaterialDetail, manual: string): DraftRow[] {
  return rows.map(row => {
    if (row.id !== id) return row
    const total = materialsTotal(detail)
    const amount = detail.items.length ? (total === null ? '' : `${total / 100n}.${(total % 100n).toString().padStart(2, '0')}`) : manual
    const costs = { ...row.costs }
    if (amount === '') delete costs.materials
    else costs.materials = amount
    const updated = { ...row }
    if (Object.keys(costs).length) updated.costs = costs
    else delete updated.costs
    if (detail.items.length || detail.waste) updated.materialDetail = { ...detail, manual }
    else delete updated.materialDetail
    return updated
  })
}
