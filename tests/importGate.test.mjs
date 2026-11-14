import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { previewSheet } from '../src/xlsxPreview.ts'

const server = await createServer({ configFile: false, plugins: [{ name: 'expose-import-gate-for-test', enforce: 'pre', transform(code, id) { return id.endsWith('/src/App.tsx') ? code.replace('function ImportGate(', 'export function ImportGate(') : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { ImportGate } = await server.ssrLoadModule('/src/App.tsx')
  const render = (preview, language = 'ua') => renderToStaticMarkup(createElement(ImportGate, { preview, language }))
  const headers = ['row_type','item_kind','description','quantity','unit','unit_price_czk','line_total_czk','material_payer','additional_work','group_key']
  const makeSheets = () => [
    { sheet:'Project', data:[['template_version','1'],['project_name','Example'],['customer','Client'],['currency','CZK']] },
    { sheet:'Items', data:[headers,['ITEM','WORK','Work','2','m²','5','10','','NO','']] },
  ]
  test('no file or sheet: action disabled with instructions', () => {
    const html = render(null)
    assert.match(html, /disabled=""/); assert.match(html, /ІМПОРТУВАТИ STAVBU/); assert.match(html, /Оберіть файл та аркуш/)
  })
  test('valid data: action remains disabled until project storage exists', () => {
    const preview = previewSheet(makeSheets(), 'Items')
    assert.equal(preview.issues.length, 0); assert.equal(preview.rows[0].issues.length, 0)
    const html = render(preview, 'cz')
    assert.match(html, /disabled=""/); assert.match(html, /IMPORTOVAT STAVBU/); assert.match(html, /ukládání staveb ještě není implementováno/)
    assert.doesNotMatch(html, /Před budoucím importem/)
  })
  test('missing fields and ambiguous row: disabled with specific reasons', () => {
    const sheets = makeSheets(); sheets[0].data[2][1] = ''; sheets[1].data[1][3] = ''
    const preview = previewSheet(sheets, 'Items')
    const html = render(preview)
    assert.match(html, /disabled=""/); assert.match(html, /Не вказано клієнта/); assert.match(html, /Перевірте кількість, одиницю та ціну/); assert.match(html, /Рядків для перевірки: 1/)
  })
  test('unsupported sheet: action disabled with format explanation', () => {
    const html = render(previewSheet([{sheet:'Other',data:[['unknown']]}], 'Other'), 'cz')
    assert.match(html, /disabled=""/); assert.match(html, /Formát listu nebyl rozpoznán/)
  })
} finally { await server.close() }
