import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { createServer } from 'vite'
import readXlsx from 'read-excel-file/node'

const server = await createServer({ configFile: false, plugins: [{ name: 'expose-catalog-for-test', enforce: 'pre', transform(code, id) { return id.endsWith('/src/App.tsx') ? code.replace('const workCatalog =', 'export const workCatalog =').replace('function searchWorkCatalog(', 'export function searchWorkCatalog(').replace('function newWorkRow(', 'export function newWorkRow(').replace('function selectWorkItem(', 'export function selectWorkItem(').replace('function appendDraftRow(', 'export function appendDraftRow(') : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { workCatalog, searchWorkCatalog, newWorkRow, selectWorkItem, appendDraftRow } = await server.ssrLoadModule('/src/App.tsx')
  test('search selects source work and pre-fills a separate blank-priced draft', () => {
    const item = searchWorkCatalog('ŠTUK')[0]
    assert.equal(item.description, 'perlinka a štuk')
    assert.equal(item.unit, 'm²')
    const row = newWorkRow(1, item)
    assert.equal(row.description, item.description); assert.equal(row.unit, item.unit)
    assert.equal(row.rate, ''); assert.equal(row.quantity, '')
    row.description = 'edited'; row.unit = 'other'; row.rate = '42'
    assert.equal(item.description, 'perlinka a štuk'); assert.equal(item.unit, 'm²')
    assert.equal(newWorkRow(2, item).rate, '')
    assert.equal(searchWorkCatalog('no such work').length, 0)
  })
  test('an explicit add creates one row and selection updates it without duplicates', () => {
    const item = searchWorkCatalog('ŠTUK')[0]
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
    const item = searchWorkCatalog('malovani bytu')[0]
    assert.equal(item.unit, '')
    const row = newWorkRow(3, item)
    assert.equal(row.unit, ''); assert.equal(row.rate, '')
    assert.deepEqual(newWorkRow(4), { id: 4, description: '', quantity: '', unit: '', rate: '', purchaser: '' })
  })
  test('catalog descriptions and units match the original source cells', { skip: !process.env.RENOVATION_XLSX_FIXTURE && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const sheets = await readXlsx(process.env.RENOVATION_XLSX_FIXTURE)
    for (const item of workCatalog) {
      const [sheet, addresses] = item.source.split(' · ')
      const [, rowNumber] = /B(\d+)\/E\d+/.exec(addresses)
      const row = sheets.find(s => s.sheet === sheet).data[Number(rowNumber) - 1]
      assert.equal(String(row[1] ?? '').trim(), item.description)
      assert.equal(String(row[4] ?? '').trim(), item.unit)
    }
  })
  test('existing calculation functions preserve totals and incomplete handling', async () => {
    const source = await readFile('src/App.tsx', 'utf8')
    let part = source.slice(source.indexOf('function hundredths('), source.indexOf('\nfunction WorkName('))
    for (const type of [': Record<CostSection, DraftRow[]>', ': DraftRow[]', ': DraftRow', ': CostSection[]', ': CostSection', ': bigint | null', ': string | null', ': bigint', ': string']) part = part.replaceAll(type, '')
    part = part.replaceAll('.reduce<bigint>', '.reduce')
    const c = vm.createContext({ Intl }); vm.runInContext(part, c)
    const row = { description: 'work', quantity: '1.25', unit: 'm²', rate: '10.10', purchaser: '' }
    assert.equal(c.rowTotal(row, 'work'), 1263n)
    assert.equal(c.rowTotal({ ...row, rate: '' }, 'work'), null)
    assert.equal(c.rowTotal({ ...row, quantity: '2', rate: '10.10' }, 'work'), 2020n)
    assert.equal(c.rowTotal({ ...row, quantity: '-1' }, 'work'), null)
    const rows = { work: [row], labor: [], materials: [{ ...row, purchaser: 'client' }], transport: [], other: [] }
    assert.equal(c.forecastCost(rows), 0n)
    assert.equal(c.expectedProfit(10000n, 1263n), 8737n)
  })
} finally {
  await server.close()
}
