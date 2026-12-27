import test from 'node:test'
import assert from 'node:assert/strict'
import { populateTestRows, exampleSheetRows, originalId, testGroups, exampleWorkName, exampleCategoryName, displayUnit } from '../src/features/estimates/fixtures/testEstimateOwner03.ts'
import { sectionSum, normalizeWorkingEstimate, emptyEstimate } from '../src/features/estimates/utils/estimate.ts'

test('only unchanged controlled example content is localized without mutating the document', () => {
  let next = 2
  const original = { id: 1, stableId: originalId, description: 'uklid stavby', quantity: '44', unit: 'hod.', rate: '300', purchaser: '', category: 'Úklid' }
  /* The historical row joins the third group only through exampleSheetRows, as on the screen. */
  const rows = exampleSheetRows(populateTestRows([original], () => next++))
  const snapshot = structuredClone(rows)
  const cz = ['Odstranění staré dlažby', 'Příprava stěn', 'Odvoz stavebního odpadu', 'Penetrace povrchů', 'Montáž elektroinstalačních bodů', 'Pokládka kabelů', 'Vodovodní přípojné body', 'Montáž sanitárních zařízení', 'Omítání stěn', 'Malování stěn a stropů', 'Pokládka podlahové krytiny', 'Úklid stavby po rekonstrukci']
  assert.deepEqual(rows.map(row => exampleWorkName(row, 'cz')), cz)
  assert.equal(exampleWorkName(rows.at(-1), 'ua'), 'Прибирання після ремонту')
  assert.deepEqual(testGroups.map(group => exampleCategoryName(rows.filter(row => (row.testGroup ?? row.category) === group), group, 'cz')), ['Demontáž a příprava', 'Elektroinstalace a instalatérské práce', 'Dokončovací práce'])
  assert.equal(exampleWorkName({ ...rows[0], description: 'Власний текст' }, 'cz'), 'Власний текст')
  assert.equal(exampleWorkName({ ...rows[0], stableId: 'user-row' }, 'cz'), rows[0].description)
  assert.equal(exampleCategoryName([{ ...rows[0], stableId: 'user-row' }], testGroups[0], 'cz'), testGroups[0])
  assert.deepEqual(['m2', 'm', 'pcs', 'trips', 'hod.'].map(x => displayUnit(x, 'ua')), ['м²', 'м', 'шт.', 'рейси', 'год.'])
  assert.deepEqual(['m2', 'm', 'pcs', 'trips', 'hod.'].map(x => displayUnit(x, 'cz')), ['m²', 'm', 'ks', 'jízdy', 'hod.'])
  assert.deepEqual(rows, snapshot)
  assert.equal(sectionSum(rows, 'work'), 16210500n)
  assert.deepEqual(normalizeWorkingEstimate({ ...emptyEstimate(), rows: { ...emptyEstimate().rows, work: rows } }).rows.work.map(row => row.unit), rows.map(row => row.unit))
})
