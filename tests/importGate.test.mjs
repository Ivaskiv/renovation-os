import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { previewSheet } from '../src/xlsxPreview.ts'

const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'expose-import-ui-for-test', enforce: 'pre', transform(code, id) { return (id.endsWith('/src/features/projects/ProjectsPanel.tsx') || id.endsWith('/src/app/navigation.ts')) ? code.replace('async function readWorkingEstimate(', 'export async function readWorkingEstimate(').replace('async function saveWorkingEstimate(', 'export async function saveWorkingEstimate(').replace('function sectionSum(', 'export function sectionSum(').replace('async function importLocalXlsx(', 'export async function importLocalXlsx(').replace('async function readLocalWorkbook(', 'export async function readLocalWorkbook(').replace('function ImportPreviewPanel(', 'export function ImportPreviewPanel(').replace('function parseGoogleFileUrl(', 'export function parseGoogleFileUrl(').replace('function WorkspaceNavigation(', 'export function WorkspaceNavigation(').replace('function InvoicePreview(', 'export function InvoicePreview(').replace('function portfolioFigures(', 'export function portfolioFigures(').replace('function portfolioTotals(', 'export function portfolioTotals(').replace('async function readPortfolio(', 'export async function readPortfolio(').replace('function CreationChoices(', 'export function CreationChoices(').replace('function draftKey(', 'export function draftKey(').replace('function readUrlDraft(', 'export function readUrlDraft(').replace('function writeUrlDraft(', 'export function writeUrlDraft(') : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { ImportPreviewPanel, parseGoogleFileUrl, CreationChoices, draftKey, readUrlDraft, writeUrlDraft, readLocalWorkbook, importLocalXlsx, readWorkingEstimate, saveWorkingEstimate, sectionSum, WorkspaceNavigation, InvoicePreview, portfolioFigures, portfolioTotals, readPortfolio, parseNavigation, navigationHash } = { ...await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx'), ...await server.ssrLoadModule('/src/app/navigation.ts'), ...await server.ssrLoadModule('/src/features/estimates/index.ts') }
  test('portfolio uses scoped reads and incomplete figures never double count source totals or separate costs', async () => {
    const item = { id: 1, kind: 'item', description: 'Work', quantity: '2', unit: 'm²', rate: '10', purchaser: '', costs: { materials: '1', delivery: '2', labor: '3', other: '4' } }
    const summary = { ...item, id: 2, kind: 'subtotal', costs: { materials: '999', delivery: '999', labor: '999', other: '999' }, source: { type: 'SUBTOTAL' } }
    const document = { version: 1, source: null, contractPrice: '100', rows: { work: [item, summary], labor: [], materials: [], transport: [], other: [] } }
    const values = portfolioFigures(document)
    assert.equal(values.price, 10000n); assert.equal(values.materials, 100n); assert.equal(values.cost, 1000n); assert.equal(values.profit, 9000n)
    assert.equal(portfolioTotals([values, values]).profit, 18000n)
    const incomplete = portfolioFigures({ ...document, rows: { ...document.rows, work: [{ ...item, costs: { materials: '1' } }, summary] } })
    assert.equal(incomplete.cost, null); assert.equal(incomplete.profit, null); assert.equal(portfolioTotals([values, incomplete]).cost, null)
    const ambiguous = portfolioFigures({ ...document, rows: { ...document.rows, labor: [{ ...item }] } })
    assert.equal(ambiguous.cost, null); assert.equal(ambiguous.materials, null); assert.equal(ambiguous.profit, null)
    const calls = []
    const client = { from: table => ({ select: () => ({ eq: (key, tenant) => ({ eq: (column, project) => ({ maybeSingle: async () => { calls.push([table, key, tenant, column, project]); return { data: null, error: null } } }) }) }) }) }
    const projects = [{ id: 'a', tenant_id: 'tenant-a', name: 'A', customer_name: null, state: 'DRAFT' }]
    const loaded = await readPortfolio(client, 'tenant-a', projects)
    assert.equal(loaded.length, 1); assert.equal(loaded[0].figures.cost, null)
    assert.ok(calls.every(call => call[1] === 'tenant_id' && call[2] === 'tenant-a' && call[3] === 'project_id' && call[4] === 'a'))
    await assert.rejects(readPortfolio(client, 'tenant-b', projects)); assert.equal(calls.length, 2)
  })
  test('invoice shows customer-facing estimate fields and excludes internal costs in UA and CZ', () => {
    const row = { id: 1, stableId: 'row-one', kind: 'item', description: 'Customer work', quantity: '2', unit: 'm²', rate: '125', purchaser: '', costs: { materials: '87654', labor: '76543', delivery: '65432', other: '54321' } }
    const subtotal = { ...row, id: 2, stableId: 'subtotal', kind: 'subtotal', description: 'Subtotal marker' }
    for (const language of ['ua', 'cz']) {
      const html = renderToStaticMarkup(createElement(InvoicePreview, { language, projectName: 'Project Alpha', companyName: 'Issuer', customerName: 'Customer', rows: [row, subtotal] }))
      assert.match(html, /Customer work/); assert.match(html, /Project Alpha/); assert.match(html, /Issuer/); assert.match(html, /Customer/); assert.match(html, /125,00 Kč/); assert.match(html, /250,00 Kč/)
      assert.doesNotMatch(html, /87654|76543|65432|54321|Subtotal marker|Прибуток|Собівартість|Маржа|Zisk|Náklady|Marže/)
      const imported = { ...row, source: { sheet: 'Sheet', row: 8, type: 'ITEM', category: '', total: '250' } }
      const importedHtml = renderToStaticMarkup(createElement(InvoicePreview, { language, projectName: 'Project Alpha', companyName: 'Issuer', customerName: 'Customer', rows: [imported] }))
      assert.match(importedHtml, /Customer work/)
      if (language === 'ua') assert.match(importedHtml, /Переклад не перевірено/)
      else assert.doesNotMatch(importedHtml, /Переклад не перевірено/)
      assert.equal((html.match(/type="checkbox"/g) || []).length, 1)
      assert.equal((html.match(/disabled=""/g) || []).length, 3)
      assert.match(html, language === 'ua' ? /Разом без ПДВ/ : /Celkem bez DPH/)
      assert.doesNotMatch(html, language === 'ua' ? /Не визначено|До сплати/ : /Neurčeno|K úhradě/)
    }
  })
  test('navigation hashes preserve project and tab, validate IDs and reproduce history entries', () => {
    const id = '12a45678-1234-4234-8234-123456789abc'
    const estimate = { section: 'projects', projectId: id, workspace: 'estimate', invalid: false }
    const invoice = { ...estimate, workspace: 'invoice' }
    const entries = [navigationHash(estimate), navigationHash(invoice), '#overview']
    assert.deepEqual(parseNavigation(entries[0]), estimate); assert.deepEqual(parseNavigation(entries[1]), invoice)
    assert.equal(parseNavigation(entries[2]).section, 'overview')
    assert.deepEqual(parseNavigation(entries[1]), invoice); assert.deepEqual(parseNavigation(entries[0]), estimate)
    assert.equal(parseNavigation('#projects?project=not-a-uuid&tab=invoice').invalid, true)
    assert.equal(parseNavigation(`#projects?project=${id}&tab=unknown`).invalid, true)
    assert.equal(parseNavigation(`#projects?project=${id}&project=${id}`).invalid, true)
    assert.equal(parseNavigation('#projects?tab=invoice').invalid, true)
    assert.equal(parseNavigation('#shifts').section, 'shifts')
  })
  test('workspace routes all sections through one menu in UA and CZ', () => {
    for (const language of ['ua', 'cz']) {
      let selectedView = ''
      const props = { language, view: 'estimate', onView: view => { selectedView = view } }
      const tree = WorkspaceNavigation(props)
      const buttons = tree.props.children.props.children[1].props.children
      assert.equal(buttons.length, 3)
      for (const item of buttons) { item.props.onClick(); assert.equal(selectedView, item.key) }
      const markup = renderToStaticMarkup(createElement(WorkspaceNavigation, props))
      assert.doesNotMatch(markup, /Alpha|Beta|owner-stages|workspace-project-tabs/)
      assert.match(markup, language === 'ua' ? /Зведення/ : /Přehled/)
      assert.equal((markup.match(/aria-current="page"/g) || []).length, 0)
    }
  })
  test('imported rows open, save and reopen separately from immutable source with revision conflicts', { skip: !process.env.RENOVATION_XLSX_FIXTURE && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const raw = await readFile(process.env.RENOVATION_XLSX_FIXTURE), file = new File([raw], 'original.xlsx')
    const sheets = await readLocalWorkbook(file), sourceSheet = sheets.find(sheet => sheet.sheet === 'kralupy2'), preview = previewSheet(sheets, 'kralupy2')
    const source = { sheet_name: 'kralupy2', source_payload: { preview, rows: sourceSheet.data.map((values, i) => ({ sheet: 'kralupy2', row_number: i + 1, values })) } }
    const original = structuredClone(source), saved = new Map()
    let fail = false
    const client = { from: table => ({ select: () => ({ eq: (key, tenant) => ({ eq: (column, project) => ({ maybeSingle: async () => {
      assert.deepEqual([key, tenant, column], ['tenant_id', 'tenant-a', 'project_id'])
      return { data: table === 'project_source_imports' ? (project === 'a' ? source : null) : saved.get(project) ?? null, error: null }
    } }) }) }) }), rpc: async (name, params) => {
      assert.equal(name, 'save_project_working_estimate')
      if (fail) return { data: null, error: { code: 'NETWORK' } }
      const prior = saved.get(params.p_project_id)
      if ((prior?.revision ?? 0) !== params.p_expected_revision) return { data: null, error: { code: '40001' } }
      const revision = params.p_expected_revision + 1
      saved.set(params.p_project_id, { revision, document: structuredClone(params.p_document) })
      return { data: [{ revision }], error: null }
    } }
    const opened = await readWorkingEstimate(client, 'tenant-a', 'a')
    assert.equal(opened.revision, 0); assert.ok(opened.document.rows.work.length > 0)
    assert.equal(opened.document.rows.work.find(row => row.source.row === 2).source.type, 'TOTAL')
    const lumpSum = opened.document.rows.work.find(row => row.source.row === 4)
    assert.equal(lumpSum.rate, '46000'); assert.equal(lumpSum.quantity, ''); assert.equal(lumpSum.unit, '')
    assert.equal(opened.document.rows.work.find(row => row.source.row === 21).rate, '')
    const row = opened.document.rows.work.find(row => row.source.type === 'ITEM' && row.rate && row.quantity)
    assert.ok(row); const oldPrice = row.rate; row.rate = '123.45'
    assert.equal(await saveWorkingEstimate(client, 'tenant-a', 'a', 0, opened.document), 1)
    const reopened = await readWorkingEstimate(client, 'tenant-a', 'a')
    assert.equal(reopened.revision, 1); assert.equal(reopened.document.rows.work.find(item => item.id === row.id).rate, '123.45')
    assert.equal(reopened.document.rows.work.find(item => item.id === row.id).source.row, row.source.row)
    assert.deepEqual(source, original); assert.notEqual(oldPrice, row.rate)
    fail = true; row.rate = '222'; await assert.rejects(saveWorkingEstimate(client, 'tenant-a', 'a', 1, opened.document)); fail = false
    assert.equal((await readWorkingEstimate(client, 'tenant-a', 'a')).document.rows.work.find(item => item.id === row.id).rate, '123.45')
    await assert.rejects(saveWorkingEstimate(client, 'tenant-a', 'a', 0, opened.document), error => error.code === '40001')
    assert.equal((await readWorkingEstimate(client, 'tenant-a', 'b')).document.rows.work.length, 0)
    assert.equal(sectionSum([{ id: 1, description: '', quantity: '', unit: '', rate: '', purchaser: '', source: { type: 'TOTAL' } }], 'work'), null)
  })
  test('RPC sends original-byte hash and actual sheet rows; rejects invalid or stale responses', { skip: !process.env.RENOVATION_XLSX_FIXTURE && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const raw = await readFile(process.env.RENOVATION_XLSX_FIXTURE)
    const bytes = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
    const file = new File([raw], 'original.xlsx'), sheets = await readLocalWorkbook(file)
    const preview = previewSheet(sheets, 'kralupy2')
    const input = { bytes, file, sheets, sheetName: 'kralupy2', preview, name: ' Site ', customer: '' }
    let user = 'user-a', calls = 0, result = { project_id: '12a45678-1234-4234-8234-123456789abc', was_created: true }, rpcError = null, payload
    const client = { auth: { getUser: async () => ({ data: { user: { id: user } }, error: null }) }, rpc: async (name, params) => { calls++; assert.equal(name, 'import_local_xlsx_stavba'); payload = params; return { data: [result], error: rpcError } } }
    assert.deepEqual(await importLocalXlsx(client, 'tenant-a', 'user-a', input), { id: result.project_id, created: true })
    assert.equal(payload.p_file_sha256, createHash('sha256').update(raw).digest('hex'))
    assert.equal(payload.p_sheet_name, 'kralupy2'); assert.equal(payload.p_tenant_id, 'tenant-a'); assert.equal(payload.p_project_name, 'Site'); assert.equal(payload.p_customer_name, null)
    const source = sheets.find(sheet => sheet.sheet === 'kralupy2')
    assert.deepEqual(payload.p_source_payload.sheets[0].rows[1], { row_number: 2, values: source.data[1] })
    assert.equal(payload.p_source_payload.preview.estimate, '363750'); assert.equal(payload.p_source_payload.preview.contract, '')
    result = { ...result, was_created: false }; assert.equal((await importLocalXlsx(client, 'tenant-a', 'user-a', input)).created, false)
    result = { project_id: 'bad-id', was_created: true }; await assert.rejects(importLocalXlsx(client, 'tenant-a', 'user-a', input))
    result = { project_id: '12a45678-1234-4234-8234-123456789abc', was_created: 'true' }; await assert.rejects(importLocalXlsx(client, 'tenant-a', 'user-a', input))
    rpcError = new Error('denied'); await assert.rejects(importLocalXlsx(client, 'tenant-a', 'user-a', input))
    const before = calls; user = 'other-user'; await assert.rejects(importLocalXlsx(client, 'tenant-a', 'user-a', input)); assert.equal(calls, before)
    user = 'user-a'; rpcError = null; result = { project_id: '12a45678-1234-4234-8234-123456789abc', was_created: true }
    client.rpc = async () => { user = 'other-user'; return { data: [result], error: null } }
    await assert.rejects(importLocalXlsx(client, 'tenant-a', 'user-a', input), /Session changed/)
  })
  test('local workbook reader parses the original workbook and preserves sheet rows', { skip: !process.env.RENOVATION_XLSX_FIXTURE && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const bytes = await readFile(process.env.RENOVATION_XLSX_FIXTURE)
    const sheets = await readLocalWorkbook(new File([bytes], 'original.xlsx'))
    assert.equal(sheets.length, 30); assert.equal(new Set(sheets.map(sheet => sheet.sheet)).size, 30)
    for (const [name, total] of [['Копія аркуша kralupy2', '359750'], ['fasada Cakovice', '219350'], ['byt Cakovice', '174110']]) {
      const preview = previewSheet(sheets, name)
      assert.equal(preview.kind, 'legacy'); assert.equal(preview.estimate, total)
      assert.equal(preview.rows.find(row => row.number === 2)?.type, 'TOTAL')
      assert.ok(preview.rows.some(row => row.number > 2 && row.type === 'ITEM'))
    }
  })
  test('selected source shows the proposed name and original sheet without creating a project', { skip: !process.env.RENOVATION_XLSX_FIXTURE && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const bytes = await readFile(process.env.RENOVATION_XLSX_FIXTURE)
    const sheets = await readLocalWorkbook(new File([bytes], 'original.xlsx'))
    const source = sheets.find(sheet => sheet.sheet === 'kralupy2')
    assert.ok(source)
    const previewServer = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'selected-sheet-test', enforce: 'pre', transform(code, id) {
      return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('function ImportPreviewPanel(', 'export function ImportPreviewPanel(').replace('useState<Sheet[]>([])', `useState<Sheet[]>(${JSON.stringify([source])})`).replace('useState<{ file: File; bytes: ArrayBuffer } | null>(null)', "useState<{ file: File; bytes: ArrayBuffer } | null>({ file: new File([], 'source.xlsx'), bytes: new ArrayBuffer(0) })").replace("const [selected, setSelected] = useState('')", "const [selected, setSelected] = useState('kralupy2')") : null
    } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
    try {
      const { ImportPreviewPanel: Panel } = await previewServer.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
      for (const language of ['ua', 'cz']) {
        const html = renderToStaticMarkup(createElement(Panel, { language, mode: 'xlsx', userId: 'user', tenantId: 'tenant', onImport: async () => {} }))
        assert.match(html, /Назва проєкту \/ аркуша|Název projektu \/ listu/)
        assert.match(html, /Аркуш джерела|Zdrojový list/)
        assert.ok((html.match(/kralupy2/g) ?? []).length >= 2)
        assert.match(html, /СТВОРИТИ STAVBU|VYTVOŘIT STAVBU/)
      }
    } finally { await previewServer.close() }
  })
  test('local workbook reader rejects corrupt and oversized files', async () => {
    await assert.rejects(readLocalWorkbook(new File(['not an xlsx'], 'broken.xlsx')))
    await assert.rejects(readLocalWorkbook(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.xlsx')), /invalid-file/)
  })
  test('URL drafts are scoped, restored, edited and cleared without storing secrets', () => {
    const values = new Map()
    globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
    try {
      const a = draftKey('user-a', 'tenant-a'), otherUser = draftKey('user-b', 'tenant-a'), otherTenant = draftKey('user-a', 'tenant-b')
      const first = 'https://docs.google.com/spreadsheets/d/abcdefghijk/edit?usp=sharing'
      const second = 'https://drive.google.com/file/d/abcdefghijk/view'
      writeUrlDraft(a, first); assert.equal(readUrlDraft(a), first)
      const props = { language: 'ua', userId: 'user-a', tenantId: 'tenant-a' }
      assert.match(renderToStaticMarkup(createElement(ImportPreviewPanel, { ...props, mode: 'url' })), /value="https:\/\/docs\.google\.com/)
      renderToStaticMarkup(createElement(ImportPreviewPanel, { ...props, mode: 'xlsx' }))
      assert.equal(readUrlDraft(a), first)
      assert.match(renderToStaticMarkup(createElement(ImportPreviewPanel, { ...props, mode: 'url' })), /ОЧИСТИТИ/)
      assert.equal(readUrlDraft(otherUser), ''); assert.equal(readUrlDraft(otherTenant), '')
      writeUrlDraft(a, second); assert.equal(readUrlDraft(a), second)
      writeUrlDraft(a, ''); assert.equal(readUrlDraft(a), '')
      values.set(a, 'not a URL'); assert.equal(readUrlDraft(a), '')
      writeUrlDraft(a, `${second}?access_token=secret`); assert.equal(values.has(a), false)
      writeUrlDraft(a, `${second}?resourcekey=secret`); assert.equal(values.has(a), false)
    } finally { delete globalThis.localStorage }
  })
  test('three distinct creation methods render in UA and CZ', () => {
    for (const [language, labels] of [['ua', ['СТВОРИТИ ВРУЧНУ', 'ІМПОРТ ЗА ПОСИЛАННЯМ', 'ЗАВАНТАЖИТИ EXCEL']], ['cz', ['VYTVOŘIT RUČNĚ', 'IMPORTOVAT ODKAZEM', 'NAHRÁT EXCEL']]]) {
      const html = renderToStaticMarkup(createElement(CreationChoices, { language, selected: 'url', onSelect: () => {} }))
      for (const label of labels) assert.ok(html.includes(label))
      assert.equal((html.match(/<button/g) ?? []).length, 3)
      assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1)
    }
  })
  test('Google URL syntax validates ID without inferring MIME or access', () => {
    const id = '109gRsfRVu6hzdgd9XW7Ub4jok_6IGOVrqEXbpFO_PaM'
    for (const url of [`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing#gid=4`, `https://drive.google.com/file/d/${id}/view?usp=sharing&resourcekey=abc`, `https://drive.google.com/open?id=${id}&usp=sharing`]) assert.equal(parseGoogleFileUrl(url), id)
    for (const url of ['https://drive.google.com/file/d/short/view', 'http://drive.google.com/file/d/abcdefghijk/view', 'https://drive.google.com.evil.test/file/d/abcdefghijk/view', 'https://user@drive.google.com/file/d/abcdefghijk/view', 'https://drive.google.com/drive/folders/abcdefghijk', 'https://drive.google.com/open?id=abcdefghijk&id=other123456', 'not a URL']) assert.equal(parseGoogleFileUrl(url), null)
  })
  test('URL and local Excel panels expose only their own input and no fake import action', () => {
    for (const language of ['ua', 'cz']) {
      const url = renderToStaticMarkup(createElement(ImportPreviewPanel, { language, mode: 'url' }))
      const xlsx = renderToStaticMarkup(createElement(ImportPreviewPanel, { language, mode: 'xlsx' }))
      assert.match(url, /type="url"/); assert.doesNotMatch(url, /type="file"/)
      assert.match(url, /<button[^>]*disabled=""[^>]*>\s*(?:ЗНАЙТИ STAVBY|NAJÍT STAVBY)<\/button>/)
      assert.match(url, /Підключення Google поки недоступне|Připojení Google zatím není dostupné/)
      const label = language === 'ua' ? 'Посилання Google Sheets або файлу Google Drive' : 'Odkaz Google Sheets nebo souboru Google Drive'
      assert.equal(url.split(label).length - 1, 1)
      assert.match(xlsx, /type="file"/); assert.doesNotMatch(xlsx, /type="url"|import-gate-button/)
      assert.match(xlsx, /accept="\.xlsx,application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet"/)
    }
  })
  test('valid and invalid URLs never enable an unavailable Google reader in UA and CZ', async () => {
    for (const [value, invalid] of [['https://docs.google.com/spreadsheets/d/109gRsfRVu6hzdgd9XW7Ub4jok_6IGOVrqEXbpFO_PaM/edit?usp=sharing', false], ['not a URL', true]]) {
      const valueServer = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'url-value-test', enforce: 'pre', transform(code, id) { return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('function ImportPreviewPanel(', 'export function ImportPreviewPanel(').replace('useState(() => readUrlDraft(key))', `useState(${JSON.stringify(value)})`) : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
      try {
        const { ImportPreviewPanel: Panel } = await valueServer.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
        for (const language of ['ua', 'cz']) {
          const html = renderToStaticMarkup(createElement(Panel, { language, mode: 'url' }))
          assert.match(html, new RegExp(`aria-invalid="${invalid}"`))
          assert.match(html, /<button[^>]*disabled=""[^>]*>\s*(?:ЗНАЙТИ STAVBY|NAJÍT STAVBY)<\/button>/)
          assert.equal(html.includes('id="source-url-status"'), invalid)
          assert.doesNotMatch(html, /ПІДКЛЮЧИТИ GOOGLE|PŘIPOJIT GOOGLE|СТВОРИТИ \d STAVB/)
        }
      } finally { await valueServer.close() }
    }
  })
} finally { await server.close() }
