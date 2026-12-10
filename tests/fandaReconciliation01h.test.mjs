import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'

// Minimal provenance: FANDA SVITINSKYJ source snapshot for project d642fd33-eeb4-4c2b-87b2-fc28038d2fc5,
// imported 2026-11-17, working revision 1; source rows 25, 36, 54 were empty and C37 was null while F37 was 5000.
// The actual workbook is required; no generated workbook is accepted as source evidence.
test('current Fanda workbook maps newly populated source rows without replacing the saved revision', { skip: !process.env.RENOVATION_FANDA_XLSX && 'Set RENOVATION_FANDA_XLSX to the supplied Fanda workbook' }, async () => {
  const bytes = await readFile(process.env.RENOVATION_FANDA_XLSX)
  const hash = createHash('sha256').update(bytes).digest('hex')
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'expose-real-workbook-reader', enforce: 'pre', transform(code, id) { return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('async function readLocalWorkbook(', 'export async function readLocalWorkbook(') : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { readLocalWorkbook } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    const { previewSheet } = await server.ssrLoadModule('/src/xlsxPreview.ts')
    const { initialEstimate, rowTotal, sectionSum } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
    const { readWorkingEstimate, saveWorkingEstimate } = await server.ssrLoadModule('/src/features/estimates/services/estimate.ts')
    const sheets = await readLocalWorkbook(new File([bytes], 'source.xlsx'))
    const sheet = sheets.find(s => s.sheet === 'FANDA SVITINSKYJ')
    assert.ok(sheet)
    const preview = previewSheet(sheets, sheet.sheet)
    const payload = { preview, rows: sheet.data.map((values, i) => ({ sheet: sheet.sheet, row_number: i + 1, values })) }
    const original = structuredClone(payload), document = initialEstimate(payload, sheet.sheet)
    assert.notEqual(hash, '315ba36e8c490cf421855b31d7f398c0c60a1f7702e59b570233e81b5fa0888d')
    assert.equal(preview.estimate, String(sheet.data[1][5]))
    assert.deepEqual(document.rows.work.map(row => row.source.row), preview.rows.map(row => row.number))
    for (const item of preview.rows) {
      const row = document.rows.work.find(entry => entry.source.row === item.number)
      assert.equal(row.source.type, item.type); assert.equal(row.source.total, item.total)
      assert.equal(row.rate, item.price); assert.equal(row.quantity, item.quantity); assert.equal(row.unit, item.unit)
    }
    for (const number of [25, 36, 54]) {
      const row = document.rows.work.find(entry => entry.source.row === number)
      assert.equal(row.kind, 'item'); assert.ok(row.description); assert.equal(row.source.total, String(sheet.data[number - 1][5]))
    }
    for (const number of [3, 29, 44, 55]) assert.equal(document.rows.work.find(row => row.source.row === number).kind, 'subtotal')
    const ref = document.rows.work.find(row => row.source.row === 37)
    assert.equal(ref.source.category, '#REF!'); assert.equal(ref.source.total, String(sheet.data[36][5])); assert.equal(ref.rate, String(sheet.data[36][2]))
    assert.equal(ref.quantity, ''); assert.equal(rowTotal(ref, 'work'), null); assert.equal(sectionSum(document.rows.work, 'work'), null)
    let saved = null, writes = 0
    const client = { from: table => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'project_source_imports' ? { sheet_name: sheet.sheet, source_payload: payload } : saved, error: null }) }) }) }) }), rpc: async (_name, args) => { writes++; saved = { revision: args.p_expected_revision + 1, document: structuredClone(args.p_document) }; return { data: [{ revision: saved.revision }], error: null } } }
    const opened = await readWorkingEstimate(client, 'tenant', 'project')
    assert.equal(writes, 0); await saveWorkingEstimate(client, 'tenant', 'project', opened.revision, opened.document)
    const reopened = await readWorkingEstimate(client, 'tenant', 'project')
    assert.equal(writes, 1); assert.deepEqual(reopened.document.rows.work, opened.document.rows.work); assert.deepEqual(payload, original)
    assert.equal(createHash('sha256').update(await readFile(process.env.RENOVATION_FANDA_XLSX)).digest('hex'), hash)
  } finally { await server.close() }
})
