import { test } from 'node:test'
import assert from 'node:assert/strict'
import { roomsArea, matCalc, MAT_PRESETS } from '../src/domain/objectScreen.ts'
import { addMaterialCost } from '../src/domain/objectScreenAdapter.ts'

test('area by rooms (preview): 4 × 3 + 2,5 × 2 = 17 m²; a room without size → no result', () => {
  assert.deepEqual(roomsArea([{ name: 'a', l: '4', w: '3' }, { name: 'b', l: '2,5', w: '2' }]), { ok: true, total: 17 })
  assert.equal(roomsArea([{ name: 'a', l: '4', w: '' }]).ok, false)
  assert.equal(roomsArea([]).ok, false)
})
test('material (preview): 20 m² × 5 kg/m² + 10 % = 110 kg → 5 bags of 25 kg → 1 100 Kč; rounding up to whole packs', () => {
  assert.deepEqual(matCalc({ area: '20', rate: '5', waste: '10', pack: '25', price: '220' }), { need: 110, packs: 5, cents: 110000 })
  assert.equal(matCalc({ area: '20', rate: '5', waste: '0', pack: '25', price: '220' }).packs, 4)
  assert.equal(matCalc({ area: '21', rate: '5', waste: '0', pack: '25', price: '220' }).packs, 5)
  assert.equal(matCalc({ area: '', rate: '5', waste: '10', pack: '25', price: '220' }), null)
  assert.equal(MAT_PRESETS.at(-1).n, 'Своє значення')
})
test('calculator result becomes one row in «Мої витрати → Матеріали» with the payer', () => {
  const doc = { version: 1, contractPrice: '', rows: { work: [], labor: [], materials: [], transport: [], other: [] } }
  const next = addMaterialCost(doc, 'Плитковий клей · 5 уп. по 25 кг', '1100', 'customer')
  assert.equal(next.rows.materials.length, 1)
  assert.deepEqual([next.rows.materials[0].description, next.rows.materials[0].rate, next.rows.materials[0].quantity, next.rows.materials[0].purchaser], ['Плитковий клей · 5 уп. по 25 кг', '1100', '1', 'client'])
})
