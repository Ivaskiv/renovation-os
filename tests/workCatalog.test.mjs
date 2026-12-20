import { test } from 'node:test'
import { systemWorkCatalog as workCatalog } from './fixtures/system-work-catalog.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import readXlsx from 'read-excel-file/node'
import { previewSheet } from '../src/xlsxPreview.ts'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const publicEstimate = await server.ssrLoadModule('/src/features/estimates/index.ts')
  const { WorkName, WorkDialog, SectionDialog, applySection, insertWorkAfter, workNameNeedsTranslation, calculatorCopy, searchWorkCatalog, newWorkRow, selectWorkItem, appendDraftRow, initialEstimate, validWorkingEstimate, normalizeWorkingEstimate, sectionSum, readWorkingEstimate, saveWorkingEstimate, updateRowCost, linkedRowCost, materialsTotal, applyMaterials, EstimateSourceSummary, CalculatorDialog, CalculatorDialogActions, rowTotal, forecastCost, expectedProfit } = await server.ssrLoadModule('/src/features/estimates/index.ts')
  test('imported work names retain their source and disclose unverified Ukrainian translation', () => {
    const row = { id: 4, description: 'uklid stavby', quantity: '8', unit: 'hod.', rate: '300', purchaser: '', source: { sheet: 'byt Cakovice', row: 8, type: 'ITEM', category: '', total: '2400' } }
    const before = structuredClone(row)
    assert.equal(workNameNeedsTranslation(row, 'ua'), true)
    assert.equal(workNameNeedsTranslation(row, 'cz'), false)
    assert.equal(workNameNeedsTranslation({ ...row, description: '' }, 'ua'), false)
    assert.equal(workNameNeedsTranslation({ ...row, source: { ...row.source, type: 'SUBTOTAL' } }, 'ua'), false)
    assert.deepEqual(row, before)
  })
  test('catalog disclosure has a localized accessible name without a visible label', () => {
    const row = { id: 0, description: '', quantity: '', unit: '', rate: '', purchaser: '' }
    for (const language of ['ua', 'cz']) {
      const html = renderToStaticMarkup(createElement(WorkName, { row, index: 0, c: calculatorCopy[language], update: () => {}, select: () => {} }))
      const label = language === 'ua' ? 'КАТАЛОГ' : 'KATALOG'
      assert.match(html, new RegExp(`<details class="work-dropdown"><summary aria-label="${label}" aria-controls="[^"]+"></summary>`))
    }
  })
  test('work dialog initializes from the selected row and preserves source data on cancel', () => {
    const rowA = { id: 7, description: 'First custom work', category: 'Editable category', unit: 'm²', quantity: '2', rate: '15', purchaser: '', source: { sheet: 'Source', row: 4, type: 'ITEM', category: 'Original category', total: '30' } }
    const rowB = { ...rowA, id: 8, description: 'Second work', category: 'Other', unit: 'ks', quantity: '3', rate: '40' }
    const before = structuredClone(rowA)
    const a = renderToStaticMarkup(createElement(WorkDialog, { row: rowA, language: 'ua', onCancel: () => {}, onApply: () => {} }))
    const b = renderToStaticMarkup(createElement(WorkDialog, { row: rowB, language: 'ua', onCancel: () => {}, onApply: () => {} }))
    assert.match(a, /First custom work/); assert.match(a, /Editable category/); assert.match(a, /value="m²"/)
    assert.match(b, /Second work/); assert.doesNotMatch(b, /First custom work/); assert.match(b, /value="ks"/)
    assert.deepEqual(rowA, before)
  })
  test('two imported rows retain independent edited costs after save and reopen', async () => {
    const payload = { preview: { kind: 'legacy', rows: [
      { number: 2, type: 'ITEM', description: 'First', quantity: '1', unit: 'm', price: '100', total: '100' },
      { number: 3, type: 'ITEM', description: 'Second', quantity: '2', unit: 'm', price: '50', total: '100' },
    ] }, rows: [{ sheet: 'Sheet', row_number: 2, values: ['', 'First'] }, { sheet: 'Sheet', row_number: 3, values: ['', 'Second'] }] }
    const original = structuredClone(payload); let saved = null
    const client = { from: table => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'projects' ? { estimate_version: 1 } : table === 'project_source_imports' ? { sheet_name: 'Sheet', source_payload: payload } : saved, error: null }) }) }) }) }), rpc: async (_name, args) => { saved = { revision: 1, document: JSON.parse(JSON.stringify(args.p_document)) }; return { data: [{ revision: 1 }], error: null } } }
    const loaded = await readWorkingEstimate(client, 'tenant', 'project')
    let rows = updateRowCost(loaded.document.rows.work, 0, 'materials', '10.25')
    rows = updateRowCost(rows, 1, 'labor', '20')
    assert.equal(rows[0].costs.labor, undefined); assert.equal(rows[1].costs.materials, undefined)
    assert.equal(linkedRowCost(rows[0]), null)
    for (const key of ['delivery', 'labor', 'other']) rows = updateRowCost(rows, 0, key, '0')
    assert.equal(linkedRowCost(rows[0]), null)
    assert.equal(linkedRowCost({ ...rows[0], materialPayer: 'contractor' }), 1025n)
    await saveWorkingEstimate(client, 'tenant', 'project', loaded.revision, { ...loaded.document, rows: { ...loaded.document.rows, work: rows } }, loaded.estimateVersion)
    const reopened = await readWorkingEstimate(client, 'tenant', 'project')
    assert.deepEqual(reopened.document.rows.work.map(row => row.costs), [{ materials: '10.25', delivery: '0', labor: '0', other: '0' }, { labor: '20' }])
    assert.deepEqual(reopened.document.rows.work.map(row => row.source.row), [2, 3]); assert.deepEqual(payload, original)
  })
  const { EstimateSheet } = await server.ssrLoadModule('/src/features/estimates/components/EstimateSheet.tsx')
  test('spreadsheet renders separate imported rows and calculated cells', () => {
    const row = (id, description) => ({ ...newWorkRow(id), description, quantity: '2', rate: '100', unit: 'm2', stableId: `source-${id}`, source: { sheet: 'Original', row: id, type: 'ITEM', category: 'Walls', total: '' } })
    const html = renderToStaticMarkup(createElement(EstimateSheet, { rows: [row(5, 'First'), row(6, 'Second')], language: 'ua', renderWork: row => createElement('input', { value: row.description, readOnly: true }), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }))
    assert.match(html, /Кільк\. 5/); assert.match(html, /Кільк\. 6/)
    assert.match(html, /Матеріали: Second/); assert.match(html, /200,00 Kč/)
  })
  test('top estimate total excludes source subtotal rows and stays unknown for incomplete items in UA and CZ', () => {
    const item = { ...newWorkRow(1), description: 'Work', quantity: '2', unit: 'm', rate: '100' }
    const subtotal = { ...newWorkRow(2), kind: 'subtotal', description: 'Source subtotal', source: { sheet: 'S', row: 3, type: 'SUBTOTAL', category: '', total: '99999' } }
    const props = { rows: [item, subtotal], renderWork: () => null, onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }
    for (const language of ['ua', 'cz']) {
      const html = renderToStaticMarkup(createElement(EstimateSheet, { ...props, language }))
      assert.match(html, language === 'ua' ? /Разом позиції кошторису/ : /Celkem položky rozpočtu/)
      assert.match(html, /<output aria-live="polite">200,00 Kč<\/output>/)
      const incomplete = renderToStaticMarkup(createElement(EstimateSheet, { ...props, language, rows: [{ ...item, rate: '' }, subtotal] }))
      assert.match(incomplete, /<output aria-live="polite">—<\/output>/)
    }
  })
  test('source categories and blank cells do not invent section membership', () => {
    const item = (id, category) => ({ ...newWorkRow(id), description: `Work ${id}`, quantity: '2', unit: 'm', rate: '10', source: { sheet: 'S', row: id, type: 'ITEM', category, total: '' } })
    const rows = [item(1, 'práce'), item(2, ''), item(3, 'práce')], before = structuredClone(rows)
    const html = renderToStaticMarkup(createElement(EstimateSheet, { rows, language: 'ua', renderWork: row => createElement('input', { value: row.description, readOnly: true }), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }))
    assert.equal((html.match(/class="estimate-group-heading"/g) ?? []).length, 3)
    assert.equal((html.match(/class="estimate-group-review"/g) ?? []).length, 3)
    assert.doesNotMatch(html, /class="estimate-group-total"/)
    assert.match(html, /<output aria-live="polite">60,00 Kč/)
    assert.deepEqual(rows, before)
  })
  test('spreadsheet uses canonical save and row targeting', async () => {
    const source = await readFile('src/features/estimates/components/EstimateWorkspace.tsx', 'utf8')
    assert.match(source, /<EstimateSheet rows=\{rows.work\}/)
    assert.match(source, /saveWorkingEstimate\(client, tenantId, projectId, revision, snapshot\)/)
    assert.match(source, /<details className="estimate-legacy-details">/)
  })
  test('new work is inserted after the selected row without changing existing source order', () => {
    const one = { ...newWorkRow(1), description: 'One', source: { sheet: 'Original', row: 4, type: 'ITEM', category: '', total: '' } }
    const section = { ...newWorkRow(2), kind: 'section', description: 'Next section' }
    const two = { ...newWorkRow(3), description: 'Two' }
    const rows = [one, section, two], before = structuredClone(rows), added = newWorkRow(4)
    assert.deepEqual(insertWorkAfter(rows, added, 1).map(row => row.id), [1, 4, 2, 3])
    assert.deepEqual(rows, before); assert.deepEqual(insertWorkAfter(rows, added, 1)[0].source, before[0].source)
    assert.deepEqual(insertWorkAfter(rows, added, null).map(row => row.id), [1, 2, 3, 4])
  })
  test('sections require names, preserve imported rows, and support editable renames', () => {
    const imported = { ...newWorkRow(1), kind: 'section', description: 'Source', source: { sheet: 'sheet', row: 1, type: 'SECTION', category: '', total: '' } }
    const before = structuredClone(imported), original = [imported]
    assert.equal(applySection(original, 2, '  ', true), original)
    const added = applySection(original, 2, '  New section  ', true)
    assert.equal(added[1].description, 'New section'); assert.equal(added[1].kind, 'section')
    assert.deepEqual(original, [before]); assert.deepEqual(added[0], before)
    const renamed = applySection(added, 2, 'Renamed', false)
    assert.equal(renamed[1].description, 'Renamed'); assert.equal(renamed[1].stableId, added[1].stableId)
    assert.deepEqual(applySection(renamed, 1, 'Overwrite', false)[0], before)
    const blank = renderToStaticMarkup(createElement(SectionDialog, { name: '', language: 'ua', onCancel: () => {}, onApply: () => {} }))
    const editing = renderToStaticMarkup(createElement(SectionDialog, { name: 'Existing', language: 'ua', onCancel: () => {}, onApply: () => {} }))
    assert.match(blank, /disabled="">ЗАСТОСУВАТИ/); assert.match(editing, /value="Existing"/)
    let cancelled = false; const actions = CalculatorDialogActions({ language: 'ua', canApply: true, onCancel: () => { cancelled = true }, onApply: () => { throw new Error('applied') } })
    actions.props.children[0].props.onClick(); assert.equal(cancelled, true); assert.deepEqual(original, [before])
  })
  test('row calculator dialogs display the selected row and cancel without applying edits', () => {
    const row = { id: 7, description: 'Selected work', quantity: '2', unit: 'm', rate: '15', purchaser: '', costs: { materials: '9' }, source: { sheet: 'Source', row: 4, type: 'ITEM', category: '', total: '30' } }
    const original = structuredClone(row); let cancelled = 0, applied = 0
    for (const [kind, title] of [['price', 'Ціна клієнту'], ['materials', 'Матеріали'], ['delivery', 'Доставка матеріалів'], ['labor', 'Оплата праці'], ['other', 'Інші витрати']]) {
      const html = renderToStaticMarkup(createElement(CalculatorDialog, { row, kind, language: 'ua', onCancel: () => cancelled++, onApply: () => applied++ }))
      assert.match(html, new RegExp(title)); assert.match(html, /Selected work/); assert.match(html, /Source · 4/)
      if (kind !== 'price' && kind !== 'materials') assert.match(html, /Недоступно/)
      if (kind === 'materials') assert.match(html, /\+ ПОЗИЦІЯ/)
    }
    const tree = CalculatorDialogActions({ language: 'ua', canApply: true, onCancel: () => cancelled++, onApply: () => applied++ })
    tree.props.children[0].props.onClick()
    assert.equal(cancelled, 1); assert.equal(applied, 0); assert.deepEqual(row, original)
  })
  test('materials detail preserves unknown values, exact totals, row identity and restore', () => {
    const item = { name: 'test', quantity: '2', unit: 'ks', price: '' }
    const detail = { items: [item], waste: '0' }
    assert.equal(materialsTotal(detail), null)
    assert.equal(materialsTotal({ items: [{ ...item, price: '1.01', quantity: '0.01' }], waste: '0' }), null)
    assert.equal(materialsTotal({ items: [{ ...item, price: '3.25' }], waste: '0' }), 650n)
    assert.equal(materialsTotal({ items: [{ ...item, price: '3.25' }], waste: '' }), null)
    const rows = [{ id: 1, description: 'first', quantity: '', unit: '', rate: '', purchaser: '' }, { id: 2, description: 'second', quantity: '', unit: '', rate: '', purchaser: '' }]
    const original = structuredClone(rows)
    const changed = applyMaterials(rows, 1, { items: [{ ...item, price: '3.25' }], waste: '0' }, '')
    assert.deepEqual(rows, original); assert.deepEqual(changed[1], rows[1]); assert.equal(changed[0].costs.materials, '6.50')
    assert.deepEqual(applyMaterials(changed, 1, { items: [], waste: '' }, ''), original)
    assert.equal(applyMaterials(rows, 1, detail, '')[0].costs, undefined)
    const withManual = [{ ...rows[0], costs: { materials: '9.00' } }]
    const itemized = applyMaterials(withManual, 1, { items: [{ ...item, price: '3.25' }], waste: '0' }, '9.00')
    assert.equal(itemized[0].materialDetail.manual, '9.00')
    assert.equal(applyMaterials(itemized, 1, { items: [], waste: '' }, itemized[0].materialDetail.manual)[0].costs.materials, '9.00')
  })
  test('itemized materials survive revision-checked save and hydration without altering source', async () => {
    const source = { sheet: 'Original', cells: ['untouched', '3.25'] }
    const baseline = { version: 1, source, contractPrice: '', rows: { work: [
      { id: 1, description: 'First', quantity: '1', unit: 'ks', rate: '10', purchaser: '', costs: { materials: '9.00' } },
      { id: 2, description: 'Second', quantity: '1', unit: 'm', rate: '20', purchaser: '' },
    ], labor: [], materials: [], transport: [], other: [] } }
    const original = structuredClone(baseline), sourceSnapshot = structuredClone(source)
    let saved = { revision: 3, document: structuredClone(baseline) }, calls = 0
    const client = {
      from: table => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'projects' ? { estimate_version: 1 } : table === 'project_source_imports' ? { sheet_name: 'Original', source_payload: structuredClone(source) } : structuredClone(saved), error: null }) }) }) }) }),
      rpc: async (name, args) => {
        assert.equal(name, 'save_project_working_estimate'); calls++
        assert.equal(args.p_tenant_id, 'tenant'); assert.equal(args.p_project_id, 'project')
        if (args.p_expected_revision !== saved.revision) return { data: null, error: { code: '40001' } }
        saved = { revision: saved.revision + 1, document: JSON.parse(JSON.stringify(args.p_document)) }
        return { data: [{ revision: saved.revision }], error: null }
      },
    }
    const opened = await readWorkingEstimate(client, 'tenant', 'project')
    const openedSnapshot = structuredClone(opened.document)
    const item = { name: 'Material <untrusted>', quantity: '2', unit: 'ks', price: '3.25' }
    const detail = { items: [item], waste: '0' }
    const editedRows = applyMaterials(opened.document.rows.work, 1, detail, '9.00')
    const draft = { ...opened.document, rows: { ...opened.document.rows, work: editedRows } }
    assert.deepEqual(opened.document, openedSnapshot)
    assert.deepEqual(editedRows[1], opened.document.rows.work[1])
    assert.equal(materialsTotal(detail), 650n); assert.equal(editedRows[0].costs.materials, '6.50')
    assert.equal(await saveWorkingEstimate(client, 'tenant', 'project', opened.revision, draft, opened.estimateVersion), 4)
    assert.equal(saved.revision, 4)
    assert.deepEqual(saved.document.rows.work[0].materialDetail, { ...detail, manual: '9.00' })
    const reopened = await readWorkingEstimate(client, 'tenant', 'project')
    assert.equal(reopened.revision, 4)
    assert.deepEqual(reopened.document.rows.work[0].materialDetail, { ...detail, manual: '9.00' })
    assert.equal(reopened.document.rows.work[0].costs.materials, '6.50')
    assert.deepEqual(reopened.document.rows.work[1], opened.document.rows.work[1])
    const html = renderToStaticMarkup(createElement(CalculatorDialog, { row: reopened.document.rows.work[0], kind: 'materials', language: 'ua', onCancel: () => {}, onApply: () => {} }))
    assert.match(html, /Material &lt;untrusted&gt;/); assert.doesNotMatch(html, /Material <untrusted>/)
    assert.match(html, /value="3.25"/); assert.match(html, /value="9.00"/); assert.match(html, /6,50/)
    const beforeConflict = structuredClone(saved)
    await assert.rejects(saveWorkingEstimate(client, 'tenant', 'project', 3, opened.document, opened.estimateVersion), error => error.code === '40001')
    assert.deepEqual(saved, beforeConflict); assert.equal(calls, 2)
    assert.deepEqual(source, sourceSnapshot); assert.deepEqual(reopened.document.source, sourceSnapshot); assert.deepEqual(baseline, original)
  })
  test('incomplete itemized material cannot be applied until required values are complete', () => {
    const row = { id: 7, description: 'Work', quantity: '', unit: '', rate: '', purchaser: '', materialDetail: { items: [{ name: 'Item', quantity: '2', unit: 'ks', price: '' }], waste: '0' } }
    const render = value => renderToStaticMarkup(createElement(CalculatorDialog, { row: value, kind: 'materials', language: 'ua', onCancel: () => {}, onApply: () => {} }))
    assert.match(render(row), /disabled="">ЗАСТОСУВАТИ/)
    const complete = { ...row, materialDetail: { ...row.materialDetail, items: [{ ...row.materialDetail.items[0], price: '3.25' }] } }
    assert.doesNotMatch(render(complete), /disabled="">ЗАСТОСУВАТИ/)
    assert.match(render(complete), /6,50/)
  })
  test('public Estimate module preserves legacy normalization and exact material calculation', async () => {
    const api = publicEstimate
    const source = { sheet: 'Original', data: ['source'] }
    const legacy = { version: 1, source, contractPrice: '', rows: { work: [{ id: 7, description: 'Work', quantity: '2', unit: 'ks', rate: '3.25', purchaser: '' }], labor: [], materials: [], transport: [], other: [] } }
    const baseline = structuredClone(legacy)
    const normalized = api.normalizeWorkingEstimate(JSON.parse(JSON.stringify(legacy)))
    assert.equal(normalized.rows.work[0].stableId, 'legacy:work:7')
    assert.equal(normalized.rows.work[0].kind, 'item')
    assert.deepEqual(normalized.source, source); assert.deepEqual(legacy, baseline)
    assert.equal(api.rowTotal(normalized.rows.work[0], 'work'), 650n)
    const incomplete = { items: [{ name: 'Item', quantity: '2', unit: 'ks', price: '' }], waste: '0' }
    assert.equal(api.materialsTotal(incomplete), null)
    assert.equal(api.materialsTotal({ ...incomplete, items: [{ ...incomplete.items[0], price: '3.25' }] }), 650n)
    assert.equal(typeof api.Calculator, 'function'); assert.equal(typeof api.saveWorkingEstimate, 'function')
  })
  test('legacy working documents normalize in memory without changing existing values', () => {
    const row = { id: 0, description: 'work', quantity: '', unit: '', rate: '5', purchaser: '' }
    const legacy = { version: 1, source: { original: true }, contractPrice: '', rows: { work: [row], labor: [], materials: [], transport: [], other: [] } }
    const before = structuredClone(legacy), first = normalizeWorkingEstimate(legacy), second = normalizeWorkingEstimate(legacy)
    assert.deepEqual(legacy, before); assert.equal(first.rows.work[0].stableId, second.rows.work[0].stableId)
    assert.equal(first.rows.work[0].kind, 'item'); assert.deepEqual(first.customColumns, [])
    assert.equal(first.rows.work[0].quantity, ''); assert.equal(first.rows.work[0].costs, undefined)
    assert.equal(validWorkingEstimate(legacy), true)
  })
  test('sections, linked costs and custom columns survive serialization without counting subtotals', () => {
    const section = { ...newWorkRow(1), kind: 'section', description: 'Section' }
    const item = { ...newWorkRow(2), description: 'Work', quantity: '2', unit: 'm²', rate: '10', costs: { materials: '12.50', labor: '0' }, customValues: { extra: '3.25' } }
    const document = { version: 1, source: null, contractPrice: '', customColumns: [{ id: 'extra', name: 'Extra' }], rows: { work: [section, item], labor: [], materials: [], transport: [], other: [] } }
    const restored = normalizeWorkingEstimate(JSON.parse(JSON.stringify(document)))
    assert.deepEqual(restored, document); assert.equal(restored.rows.work[0].kind, 'section')
    assert.equal(restored.rows.work[1].costs.delivery, undefined); assert.equal(restored.rows.work[1].costs.labor, '0')
    assert.equal(sectionSum(restored.rows.work, 'work'), 2000n)
    assert.equal(validWorkingEstimate({ ...document, customColumns: [{ id: 'extra', name: 'A' }, { id: 'extra', name: 'B' }] }), false)
    assert.equal(validWorkingEstimate({ ...document, rows: { ...document.rows, work: [section, { ...item, costs: { materials: 0 } }] } }), false)
    assert.equal(validWorkingEstimate({ ...document, rows: { ...document.rows, work: [section, { ...item, customValues: { missing: '1' } }] } }), false)
    assert.equal(validWorkingEstimate({ ...document, rows: { ...document.rows, work: [section, { ...item, stableId: section.stableId }] } }), false)
    assert.equal(validWorkingEstimate({ ...document, rows: { ...document.rows, work: [{ ...section, kind: 'unknown' }] } }), false)
  })
  test('loading legacy saved data does not write and explicit save retains new fields', async () => {
    const legacy = { version: 1, source: { untouched: 'source' }, contractPrice: '', rows: { work: [{ id: 7, description: 'work', quantity: '1', unit: 'm', rate: '2', purchaser: '' }], labor: [], materials: [], transport: [], other: [] } }
    const original = structuredClone(legacy); let saved = { revision: 3, document: legacy }, writes = 0
    const client = { from: table => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'projects' ? { estimate_version: 1 } : table === 'project_source_imports' ? null : saved, error: null }) }) }) }) }), rpc: async (name, args) => {
      assert.equal(name, 'save_project_working_estimate'); assert.equal(args.p_expected_revision, 3); writes++
      saved = { revision: 4, document: structuredClone(args.p_document) }; return { data: [{ revision: 4 }], error: null }
    } }
    const loaded = await readWorkingEstimate(client, 'tenant', 'project')
    assert.equal(writes, 0); assert.deepEqual(legacy, original); assert.equal(loaded.document.rows.work[0].stableId, 'legacy:work:7')
    loaded.document.customColumns = [{ id: 'extra', name: 'Extra' }]
    loaded.document.rows.work[0].costs = { materials: '10' }
    loaded.document.rows.work[0].customValues = { extra: '5' }
    assert.equal(await saveWorkingEstimate(client, 'tenant', 'project', loaded.revision, loaded.document, loaded.estimateVersion), 4)
    const reopened = await readWorkingEstimate(client, 'tenant', 'project')
    assert.equal(writes, 1); assert.equal(reopened.document.rows.work[0].costs.materials, '10')
    assert.equal(reopened.document.rows.work[0].customValues.extra, '5'); assert.deepEqual(reopened.document.source, original.source)
  })
  test('original imported row identity, ordering and subtotals are retained', { skip: !process.env.RENOVATION_XLSX_FIXTURE && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const sheets = await readXlsx(process.env.RENOVATION_XLSX_FIXTURE), sheet = sheets.find(item => item.sheet === 'kralupy2')
    const payload = { preview: previewSheet(sheets, 'kralupy2'), rows: sheet.data.map((values, index) => ({ sheet: sheet.sheet, row_number: index + 1, values })) }
    const before = structuredClone(payload), document = initialEstimate(payload, sheet.sheet)
    assert.deepEqual(payload, before); assert.equal(document.source, payload)
    assert.deepEqual(document.rows.work.map(row => row.source.row), payload.preview.rows.map(row => row.number))
    assert.equal(document.rows.work.find(row => row.source.row === 2).kind, 'total')
    assert.equal(document.rows.work.find(row => row.source.row === 3).kind, 'subtotal')
    assert.equal(document.rows.work.find(row => row.source.row === 4).rate, '46000')
    assert.equal(document.rows.work.find(row => row.source.row === 4).quantity, '')
    assert.deepEqual(normalizeWorkingEstimate(JSON.parse(JSON.stringify(document))).rows.work.map(row => row.stableId), document.rows.work.map(row => row.stableId))
  })
  test('real kralupy2 subtotal rows render compactly without inventing item data', { skip: !process.env.RENOVATION_XLSX_FIXTURE && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const sheets = await readXlsx(process.env.RENOVATION_XLSX_FIXTURE), sheet = sheets.find(item => item.sheet === 'kralupy2')
    const payload = { preview: previewSheet(sheets, sheet.sheet), rows: sheet.data.map((values, index) => ({ sheet: sheet.sheet, row_number: index + 1, values })) }
    const original = structuredClone(payload), document = initialEstimate(payload, sheet.sheet)
    for (const number of [32, 41, 57, 73, 84, 95, 106, 117]) {
      const imported = payload.preview.rows.find(row => row.number === number)
      const row = document.rows.work.find(item => item.source.row === number)
      assert.equal(imported.type, 'SUBTOTAL'); assert.ok(imported.issues.includes('reviewType')); assert.equal(row.source.total, '0')
      const html = renderToStaticMarkup(createElement(EstimateSourceSummary, { row, language: 'ua', source: payload }))
      assert.match(html, /estimate-section-row/); assert.match(html, /Проміжний підсумок/); assert.match(html, /Потребує перевірки/)
      assert.doesNotMatch(html, /Немає даних|Сума рядка|<input/); assert.doesNotMatch(html, />0(?:[,.]00)?(?: Kč)?</)
    }
    assert.equal(document.rows.work.find(row => row.source.row === 4).source.type, 'ITEM')
    const item = { id: 999, description: 'work', quantity: '2', unit: 'm', rate: '10', purchaser: '' }
    assert.equal(sectionSum([item, ...document.rows.work.filter(row => [3, 16, 32].includes(row.source.row))], 'work'), 2000n)
    assert.deepEqual(payload, original)
  })
  test('search selects source work and pre-fills a separate blank-priced draft', () => {
    const item = searchWorkCatalog('ŠTUK', workCatalog)[0]
    assert.equal(item.description, 'perlinka a štuk')
    assert.equal(item.unit, 'm²')
    const row = newWorkRow(1, item)
    assert.equal(row.description, item.description); assert.equal(row.unit, item.unit)
    assert.equal(row.rate, ''); assert.equal(row.quantity, '')
    row.description = 'edited'; row.unit = 'other'; row.rate = '42'
    assert.equal(item.description, 'perlinka a štuk'); assert.equal(item.unit, 'm²')
    assert.equal(newWorkRow(2, item).rate, '')
    assert.equal(searchWorkCatalog('no such work', workCatalog).length, 0)
  })
  test('an explicit add creates one row and selection updates it without duplicates', () => {
    const item = searchWorkCatalog('ŠTUK', workCatalog)[0]
    const rows = appendDraftRow([], 11)
    assert.equal(rows.length, 1)
    const edited = [{ ...rows[0], quantity: '2', rate: '7.50' }]
    const selected = selectWorkItem(edited, 11, item)
    assert.equal(selected.length, 1)
    assert.equal(selected[0].id, 11)
    assert.equal(selected[0].description, item.description)
    assert.equal(selected[0].unit, item.unit)
    assert.equal(selected[0].quantity, '2'); assert.equal(selected[0].rate, '7.50')
    assert.equal(selectWorkItem(selected, 11, item).length, 1)
    assert.equal(appendDraftRow(selected, 12).length, 2)
  })
  test('missing unit and new manual row stay empty', () => {
    const item = searchWorkCatalog('malovani bytu', workCatalog)[0]
    assert.equal(item.unit, undefined)
    const row = newWorkRow(3, item)
    assert.equal(row.unit, ''); assert.equal(row.rate, '')
    const empty = newWorkRow(4)
    assert.match(empty.stableId, /^row:/); assert.equal(empty.kind, 'item')
    assert.deepEqual({ ...empty, stableId: undefined }, { id: 4, stableId: undefined, kind: 'item', description: '', quantity: '', unit: '', rate: '', purchaser: '' })
    assert.notEqual(empty.stableId, newWorkRow(4).stableId)
  })
  test('catalog descriptions and units match the original source cells', { skip: !process.env.RENOVATION_XLSX_FIXTURE && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const sheets = await readXlsx(process.env.RENOVATION_XLSX_FIXTURE)
    for (const item of workCatalog) {
      const [sheet, addresses] = item.source.split(' · ')
      const [, rowNumber] = /B(\d+)\/E\d+/.exec(addresses)
      const row = sheets.find(s => s.sheet === sheet).data[Number(rowNumber) - 1]
      assert.equal(String(row[1] ?? '').trim(), item.description)
      assert.equal(String(row[4] ?? '').trim(), item.unit ?? '')
    }
  })
  test('existing calculation functions preserve totals and incomplete handling', async () => {
    const row = { description: 'work', quantity: '1.25', unit: 'm²', rate: '10.10', purchaser: '' }
    assert.equal(rowTotal(row, 'work'), 1263n)
    assert.equal(rowTotal({ ...row, rate: '' }, 'work'), null)
    assert.equal(rowTotal({ ...row, quantity: '2', rate: '10.10' }, 'work'), 2020n)
    assert.equal(rowTotal({ ...row, quantity: '-1' }, 'work'), null)
    const rows = { work: [row], labor: [], materials: [{ ...row, purchaser: 'client' }], transport: [], other: [] }
    assert.equal(forecastCost(rows), 0n)
    assert.equal(expectedProfit(10000n, 1263n), 8737n)
  })
} finally {
  await server.close()
}
