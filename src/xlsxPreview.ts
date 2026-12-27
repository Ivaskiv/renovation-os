import type { Sheet, Row } from 'read-excel-file/universal'

export type PreviewRow = { number: number; type: string; description: string; quantity: string; unit: string; price: string; total: string; payer: string; additional: string; groupKey?: string; issues: string[] }
export type ImportPreview = { kind: 'canonical' | 'legacy' | 'unsupported'; name: string; estimate: string; customer: string; contract: string; rows: PreviewRow[]; issues: string[] }
const text = (value: unknown) => value == null ? '' : String(value).trim()
const decimal = (value: string) => /^(\d{1,9})(?:[.,]\d{1,2})?$/.test(value)
const minor = (value: string) => { const [a, b = ''] = value.replace(',', '.').split('.'); return BigInt(a) * 100n + BigInt(b.padEnd(2, '0')) }
const headers = ['row_type', 'item_kind', 'description', 'quantity', 'unit', 'unit_price_czk', 'line_total_czk', 'material_payer', 'additional_work', 'group_key']
const blank = (r: Row) => r.every(value => text(value) === '')

export function previewSheet(sheets: Sheet[], selected: string): ImportPreview {
  const sheet = sheets.find(s => s.sheet === selected)
  const project = sheets.find(s => s.sheet === 'Project')
  const items = sheets.find(s => s.sheet === 'Items')
  const metadata: Record<string, string> = Object.create(null)
  const issues: string[] = []
  if (project) for (const row of project.data) { const key = text(row[0]); if (key) { if (key in metadata) issues.push('duplicateMetadata'); metadata[key] = text(row[1]) } }
  const itemHeaders = items?.data[0]?.map(text) ?? []
  if ((selected === 'Project' || selected === 'Items') && project && items && metadata.template_version === '1' && headers.every(h => itemHeaders.includes(h)) && new Set(itemHeaders).size === itemHeaders.length) {
    const index = (key: string) => itemHeaders.indexOf(key)
    if (!metadata.project_name) issues.push('missingProject')
    if (!metadata.customer) issues.push('missingCustomer')
    if (metadata.currency !== 'CZK') issues.push('currency')
    for (const key of ['contract_amount', 'estimate_amount']) if (metadata[key] && !decimal(metadata[key])) issues.push('invalidMetadata')
    const rows: PreviewRow[] = []
    for (const [i, row] of items.data.entries()) {
      if (i === 0 || blank(row)) continue
      const get = (key: string) => text(row[index(key)])
      const type = get('row_type').toUpperCase(), kind = get('item_kind').toUpperCase(), description = get('description'), quantity = get('quantity'), unit = get('unit'), price = get('unit_price_czk'), total = get('line_total_czk'), payer = get('material_payer').toUpperCase(), additional = get('additional_work').toUpperCase(), errors: string[] = []
      if (!['ITEM', 'SUBTOTAL', 'TOTAL'].includes(type)) errors.push('invalidType')
      if (type === 'ITEM') {
        if (!['WORK', 'MATERIAL'].includes(kind)) errors.push('invalidKind')
        if (!description) errors.push('missingDescription')
        if (!decimal(quantity) || !decimal(price) || !unit) errors.push('missingValues')
        if (kind === 'MATERIAL' && !['CONTRACTOR', 'CLIENT'].includes(payer) || kind === 'WORK' && payer) errors.push('invalidPayer')
        if (!['YES', 'NO'].includes(additional)) errors.push('additional')
        if (total && !decimal(total)) errors.push('invalidTotal')
        else if (total && decimal(quantity) && decimal(price) && minor(total) !== (minor(quantity) * minor(price) + 50n) / 100n) errors.push('mismatch')
      } else if (type === 'SUBTOTAL' && !get('group_key')) errors.push('ambiguousSubtotal')
      rows.push({ number: i + 1, type: type || '?', description, quantity, unit, price, total, payer, additional, ...(get('group_key') ? { groupKey: get('group_key') } : {}), issues: errors })
    }
    if (!rows.some(row => row.type === 'ITEM')) issues.push('noItems')
    return { kind: 'canonical', name: metadata.project_name, estimate: metadata.estimate_amount || '', customer: metadata.customer || '', contract: metadata.contract_amount || '', rows, issues }
  }
  if (!sheet) return { kind: 'unsupported', name: '', estimate: '', customer: '', contract: '', rows: [], issues: ['unsupported'] }
  const head = sheet.data[0]?.map(text) ?? []
  const common = ['Kategorie', 'Druh práce', 'Cena za jednotku', 'Mn.', 'Jednotky měření', 'Cena']
  const isSeven = head.length === 7 && head[2] === 'mat' && [head[0], head[1], ...head.slice(3)].every((x, i) => x === common[i])
  const isSix = head.length === 6 && common.every((x, i) => head[i] === x)
  if (!isSeven && !isSix) return flexibleLegacy(sheet.data, selected)
  const p = isSeven ? 3 : 2, q = p + 1, u = p + 2, t = p + 3
  const rows: PreviewRow[] = []
  for (const [i, row] of sheet.data.entries()) {
    if (i === 0) continue
    const description = text(row[1]), price = text(row[p]), quantity = text(row[q]), unit = text(row[u]), total = text(row[t]), category = text(row[0]), material = isSeven ? text(row[2]) : ''
    if (!description && !price && !quantity && !total && !material && !category) continue
    let type = 'NOTE'; const errors: string[] = []
    if (i === 1 && total && !description && !price) { type = 'TOTAL'; errors.push('cached') }
    else if (!description && !price && !quantity && total) { type = 'SUBTOTAL'; errors.push('reviewType', 'cached') }
    else if (price || quantity || material || (description && category)) { type = 'ITEM'; if (!description) errors.push('missingDescription'); if (!quantity || !unit || !price) errors.push('missingValues'); if (material) errors.push('materialUnknown'); errors.push('reviewType') }
    else { errors.push('reviewType') }
    rows.push({ number: i + 1, type, description: description || category, quantity, unit: type === 'ITEM' && !quantity ? '' : unit, price, total, payer: '', additional: '', issues: errors })
  }
  return { kind: 'legacy', name: selected, estimate: text(sheet.data[1]?.[t]), customer: '', contract: '', rows, issues: ['legacy', 'cached', 'missingCustomer'] }
}

/* Owner sheets that are not the exact 6/7-column template: columns are found by their header names.
   Covers an empty A1 (no "Kategorie") and the 10-column layout with a "Materiály" block before the work price,
   where the row total = material sum + work. Such rows become lump-sum lines at the source total, flagged for review,
   so the imported estimate always reconciles with the sheet total. */
const norm = (value: unknown) => text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ')
export type SheetLayout = { header: number; category: number; description: number; price: number; quantity: number; unit: number; total: number; material: number }
export function detectLayout(data: Row[]): SheetLayout | null {
  for (let h = 0; h < Math.min(3, data.length); h++) {
    const head = (data[h] ?? []).map(norm)
    const description = head.indexOf('druh prace')
    const total = head.lastIndexOf('cena')
    if (description < 0 || total <= description) continue
    let price = head.indexOf('cena za jednotku')
    if (price < 0) price = head.findIndex((x, i) => x === 'cena' && i > description && i < total)
    const quantity = head.findIndex((x, i) => x === 'mn.' && i > Math.max(description, price))
    const unit = head.findIndex((x, i) => x.startsWith('jednotk') && i > description)
    if (price < 0 || quantity < 0 || unit < 0) continue
    const materialsAt = head.findIndex((x, i) => (x === 'materialy' || x === 'mat') && i > description && i < price)
    const material = materialsAt < 0 ? -1 : head[materialsAt] === 'mat' ? materialsAt : price - 1
    return { header: h, category: description > 0 ? 0 : -1, description, price, quantity, unit, total, material }
  }
  return null
}
function flexibleLegacy(data: Row[], selected: string): ImportPreview {
  const layout = detectLayout(data)
  if (!layout) return { kind: 'unsupported', name: selected, estimate: '', customer: '', contract: '', rows: [], issues: ['unsupported'] }
  const rows: PreviewRow[] = []
  let estimate = '', seenData = false
  for (const [i, row] of data.entries()) {
    if (i <= layout.header) continue
    const cell = (c: number) => c < 0 ? '' : text(row[c])
    const description = cell(layout.description), category = cell(layout.category), total = cell(layout.total), material = cell(layout.material)
    let price = cell(layout.price), quantity = cell(layout.quantity), unit = cell(layout.unit)
    if (!description && !price && !quantity && !total && !material && !category) continue
    let type = 'NOTE'; const errors: string[] = []
    if (!seenData && total && !description && !price && !category) { type = 'TOTAL'; errors.push('cached'); estimate = total }
    else if (!description && !price && !quantity && total) { type = 'SUBTOTAL'; errors.push('reviewType', 'cached') }
    else if (price || quantity || (material && material !== '0') || (description && category)) {
      type = 'ITEM'
      if (material && material !== '0' && total) { price = total; quantity = ''; unit = ''; errors.push('materialUnknown') }
      if (!description) errors.push('missingDescription')
      if (!quantity || !unit || !price) errors.push('missingValues')
      if (!quantity) unit = ''
      errors.push('reviewType')
    } else errors.push('reviewType')
    seenData = true
    rows.push({ number: i + 1, type, description: description || category, quantity, unit, price, total, payer: '', additional: '', issues: errors })
  }
  return { kind: 'legacy', name: selected, estimate, customer: '', contract: '', rows, issues: ['legacy', 'cached', 'missingCustomer'] }
}
