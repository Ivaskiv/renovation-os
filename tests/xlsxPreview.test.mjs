import { test } from 'node:test'
import assert from 'node:assert/strict'
import readXlsx from 'read-excel-file/node'
import { previewSheet } from '../src/xlsxPreview.ts'

const workbookPath = process.env.RENOVATION_XLSX_FIXTURE
const samples = [
  ['Копія аркуша kralupy2', '359750', 5, 'materialUnknown'],
  ['fasada Cakovice', '219350', 9, 'missingDescription'],
  ['byt Cakovice', '174110', 23, null],
]
for (const [name, total, rowNumber, issue] of samples) {
  test(`historical sheet: ${name}`, { skip: !workbookPath && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
    const preview = previewSheet(await readXlsx(workbookPath), name)
    assert.equal(preview.kind, 'legacy')
    assert.equal(preview.estimate, total)
    assert.equal(preview.rows.find(row => row.number === 2)?.type, 'TOTAL')
    assert.equal(preview.rows.find(row => row.number === 3)?.type, 'SUBTOTAL')
    assert.equal(preview.rows.find(row => row.number === 2)?.type === 'ITEM', false)
    assert.equal(preview.rows.find(row => row.number === 3)?.type === 'ITEM', false)
    const row = preview.rows.find(entry => entry.number === rowNumber)
    assert.ok(row)
    if (issue) assert.ok(row.issues.includes(issue))
    else { assert.equal(row.quantity, '8.5'); assert.equal(row.price, '400'); assert.equal(row.total, '3400') }
    assert.equal(preview.contract, '')
  })
}

test('canonical v1 validates fields, separates totals and leaves contract empty', () => {
  const headers = ['row_type','item_kind','description','quantity','unit','unit_price_czk','line_total_czk','material_payer','additional_work','group_key']
  const sheets = [
    { sheet:'Project', data:[['template_version','1'],['project_name','Example'],['customer',''],['currency','CZK'],['estimate_amount','100']] },
    { sheet:'Items', data:[headers,['ITEM','MATERIAL','Paint','2','ks','5','10','CLIENT','NO',''],['SUBTOTAL','','Group','','','','10','','','g'],['TOTAL','','Total','','','','10','','',''],['ITEM','WORK','Incomplete','','','5','','','YES','']] },
  ]
  const p = previewSheet(sheets, 'Items')
  assert.equal(p.kind, 'canonical'); assert.equal(p.contract, ''); assert.ok(p.issues.includes('missingCustomer'))
  assert.deepEqual(p.rows.map(r => r.type), ['ITEM','SUBTOTAL','TOTAL','ITEM'])
  assert.equal(p.rows[0].payer, 'CLIENT'); assert.ok(p.rows[3].issues.includes('missingValues'))
  sheets[1].data[1][6] = '11'
  assert.ok(previewSheet(sheets, 'Project').rows[0].issues.includes('mismatch'))
})

test('unsupported layouts are not treated as projects', () => {
  assert.equal(previewSheet([{sheet:'Other',data:[['unrecognized']]}], 'Other').kind, 'unsupported')
})

test('similarly named Kralupy sheets retain their distinct source totals', { skip: !workbookPath && 'Set RENOVATION_XLSX_FIXTURE to the original workbook' }, async () => {
  const sheets = await readXlsx(workbookPath)
  const original = previewSheet(sheets, 'kralupy2')
  const copy = previewSheet(sheets, 'Копія аркуша kralupy2')
  assert.equal(original.name, 'kralupy2')
  assert.equal(copy.name, 'Копія аркуша kralupy2')
  assert.equal(original.estimate, '363750')
  assert.equal(copy.estimate, '359750')
  assert.ok(original.rows.every(row => row.issues.length > 0))
  assert.ok(copy.rows.every(row => row.issues.length > 0))
})
