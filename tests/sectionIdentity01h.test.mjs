import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { previewSheet } from '../src/xlsxPreview.ts'

const headers = ['row_type','item_kind','description','quantity','unit','unit_price_czk','line_total_czk','material_payer','additional_work','group_key']
const data = [headers, ['ITEM','WORK','First','2','m','10','20','','NO','G1'], ['ITEM','WORK','Second','1','m','30','30','','NO','G1'], ['SUBTOTAL','','Walls','','','','999','','','G1'], ['ITEM','WORK','Unassigned','1','m','7','7','','NO','']]
const sheets = [{ sheet: 'Project', data: [['template_version','1'],['project_name','Test'],['customer','Client'],['currency','CZK']] }, { sheet: 'Items', data }]

test('explicit source section survives preview, working save/reload and rendering without counting source subtotal', async () => {
  const preview = previewSheet(sheets, 'Items')
  assert.equal(preview.rows[0].groupKey, 'G1')
  const payload = { preview, rows: data.map((values, index) => ({ sheet: 'Items', row_number: index + 1, values })) }
  let saved = null
  const client = { from: table => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'project_source_imports' ? { sheet_name: 'Items', source_payload: payload } : saved, error: null }) }) }) }) }), rpc: async (_name, args) => { saved = { revision: args.p_expected_revision + 1, document: structuredClone(args.p_document) }; return { data: [{ revision: saved.revision }], error: null } } }
  const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { readWorkingEstimate, saveWorkingEstimate } = await server.ssrLoadModule('/src/features/estimates/services/estimate.ts')
    const { initialEstimate } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
    const withoutHeader = initialEstimate({ ...payload, rows: payload.rows.slice(1) }, 'Items')
    assert.equal(withoutHeader.rows.work[0].source.groupKey, 'G1')
    const { EstimateSheet } = await server.ssrLoadModule('/src/features/estimates/components/EstimateSheet.tsx')
    const opened = await readWorkingEstimate(client, 'tenant', 'project')
    assert.deepEqual(opened.document.rows.work.map(row => row.source.groupKey ?? null), ['G1', 'G1', 'G1', null])
    saved = { revision: 1, document: structuredClone(opened.document) }
    for (const row of saved.document.rows.work) delete row.source.groupKey
    const older = await readWorkingEstimate(client, 'tenant', 'project')
    assert.deepEqual(older.document.rows.work.map(row => row.source.groupKey ?? null), ['G1', 'G1', 'G1', null])
    assert.equal(saved.document.rows.work[0].source.groupKey, undefined)
    saved = null
    await saveWorkingEstimate(client, 'tenant', 'project', opened.revision, opened.document)
    const reopened = await readWorkingEstimate(client, 'tenant', 'project')
    assert.deepEqual(reopened.document.rows.work.map(row => row.source.row), [2,3,4,5])
    assert.deepEqual(reopened.document.rows.work.map(row => row.source.groupKey ?? null), ['G1', 'G1', 'G1', null])
    const html = renderToStaticMarkup(createElement(EstimateSheet, { rows: reopened.document.rows.work, language: 'ua', renderWork: row => createElement('span', null, row.description), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }))
    assert.equal((html.match(/class="estimate-group-heading"/g) ?? []).length, 2)
    assert.equal((html.match(/class="estimate-group-total"/g) ?? []).length, 1)
    assert.match(html, /ВСЬОГО<\/th><td>50,00 Kč/)
    assert.ok(html.indexOf('First') < html.indexOf('Second'))
    assert.equal((html.match(/class="estimate-group-review"/g) ?? []).length, 1)
    assert.doesNotMatch(html, /<small>Без визначеного розділу<\/small>/)
    const reviewRows = [...reopened.document.rows.work, { ...reopened.document.rows.work[3], id: 99, stableId: 'review-99', description: 'Another unassigned' }]
    const review = renderToStaticMarkup(createElement(EstimateSheet, { rows: reviewRows, language: 'ua', renderWork: row => createElement('span', null, row.description), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }))
    assert.equal((review.match(/class="estimate-group-review"/g) ?? []).length, 1)
    assert.ok(review.indexOf('Unassigned') < review.indexOf('Another unassigned'))
    const reordered = [reopened.document.rows.work[0], reopened.document.rows.work[3], reopened.document.rows.work[1], reopened.document.rows.work[2]]
    const ambiguous = renderToStaticMarkup(createElement(EstimateSheet, { rows: reordered, language: 'ua', renderWork: row => createElement('span', null, row.description), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }))
    assert.equal((ambiguous.match(/class="estimate-group-heading"/g) ?? []).length, 3)
    assert.match(ambiguous, /class="estimate-group-review"/)
    const technicalTitle = reopened.document.rows.work.map(row => row.source.type === 'SUBTOTAL' ? { ...row, description: 'G1' } : row)
    const technical = renderToStaticMarkup(createElement(EstimateSheet, { rows: technicalTitle, language: 'ua', renderWork: row => createElement('span', null, row.description), onChange() {}, onSelect() {}, onEdit() {}, onCalculator() {}, onAdd() {}, onSection() {}, onRename() {} }))
    assert.doesNotMatch(technical, /value="G1"/)
    assert.match(technical, /class="estimate-group-review"/)
    assert.ok(ambiguous.indexOf('First') < ambiguous.indexOf('Unassigned') && ambiguous.indexOf('Unassigned') < ambiguous.indexOf('Second'))

  } finally { await server.close() }
})
