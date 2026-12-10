import type { DraftRow, Language } from '../types'
import { insertWorkAfter, newWorkRow } from '../utils/estimate.ts'

export const testProjectId = '26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5'
export const originalId = 'row:1da2ee84-42e0-4105-ba7c-efc9b99c1a6f'
export const testGroups = ['Демонтаж і підготовка', 'Електрика і сантехніка', 'Оздоблення і завершення'] as const
const examples = [
  ['demolition', 0, 'Демонтаж старої плитки', '20', 'm2', '350'],
  ['preparation', 0, 'Підготовка стін', '90', 'm2', '180'],
  ['waste', 0, 'Вивезення будівельного сміття', '2', 'trips', '2500'],
  ['primer', 0, 'Ґрунтування поверхонь', '100', 'm2', '65'],
  ['electrical-points', 1, 'Монтаж електричних точок', '18', 'pcs', '950'],
  ['cable', 1, 'Прокладання кабелю', '85', 'm', '115'],
  ['water-points', 1, 'Водопровідні точки', '5', 'pcs', '1800'],
  ['fixtures', 1, 'Монтаж сантехнічних приладів', '3', 'pcs', '2400'],
  ['plaster', 2, 'Штукатурка стін', '110', 'm2', '300'],
  ['painting', 2, 'Фарбування стін і стель', '145', 'm2', '150'],
  ['floor', 2, 'Укладання підлогового покриття', '39', 'm2', '420'],
] as const

// Preserve existing rows and their edits; only the original receives a separate display grouping.
export function populateTestRows(rows: DraftRow[], nextId: () => number): DraftRow[] | null {
  const original = rows.find(row => row.stableId === originalId)
  if (!original) return null
  const existing = new Set(rows.map(row => row.stableId))
  const additions: DraftRow[] = examples.filter(([key]) => !existing.has(`test-owner-03:${key}`)).map(([key, group, description, quantity, unit, rate]) => ({ ...newWorkRow(nextId(), { description, unit }), stableId: `test-owner-03:${key}`, category: testGroups[group], quantity, rate }))
  if (!additions.length) return rows
  let others = rows.filter(row => row.stableId !== originalId)
  // Put missing samples next to their existing groups, without rewriting any existing row.
  for (const row of additions) {
    const last = others.findLast(item => item.category === row.category && item.stableId?.startsWith('test-owner-03:'))
    others = insertWorkAfter(others, row, last?.id ?? null)
  }
  return [...others, original]
}

// Display translations apply only while the controlled source value is unchanged.
const czechGroups = ['Demontáž a příprava', 'Elektroinstalace a instalatérské práce', 'Dokončovací práce'] as const
const czechNames: Record<string, string> = {
  demolition: 'Odstranění staré dlažby', preparation: 'Příprava stěn', waste: 'Odvoz stavebního odpadu', primer: 'Penetrace povrchů',
  'electrical-points': 'Montáž elektroinstalačních bodů', cable: 'Pokládka kabelů', 'water-points': 'Vodovodní přípojné body',
  fixtures: 'Montáž sanitárních zařízení', plaster: 'Omítání stěn', painting: 'Malování stěn a stropů', floor: 'Pokládka podlahové krytiny',
}
export function exampleWorkName(row: DraftRow, language: Language): string {
  if (row.stableId === originalId && row.testGroup === testGroups[2] && row.description === 'uklid stavby') return language === 'ua' ? 'Прибирання після ремонту' : 'Úklid stavby po rekonstrukci'
  const example = examples.find(([key, , description]) => row.stableId === `test-owner-03:${key}` && row.description === description)
  return example && language === 'cz' ? czechNames[example[0]] : row.description
}
export function exampleCategoryName(rows: DraftRow[], category: string, language: Language): string {
  const index = testGroups.findIndex(group => group === category)
  if (language !== 'cz' || index < 0 || !rows.length) return category
  return rows.every(row => examples.some(([key, group]) => row.stableId === `test-owner-03:${key}` && group === index) || (row.stableId === originalId && row.testGroup === category)) ? czechGroups[index] : category
}
export function displayUnit(value: string, language: Language): string {
  const units: Record<string, [string, string]> = { m2: ['м²', 'm²'], m: ['м', 'm'], pcs: ['шт.', 'ks'], trips: ['рейси', 'jízdy'], 'hod.': ['год.', 'hod.'] }
  return units[value]?.[language === 'ua' ? 0 : 1] ?? value
}

// Fixed, explicitly requested example values; never rewrite an existing row.
const exampleCosts = {
  materials: [['Ґрунтовка', 'Penetrace', '6000'], ['Штукатурна суміш', 'Omítková směs', '14000'], ['Електричний кабель', 'Elektrický kabel', '9000'], ['Фарба', 'Barva', '16000']],
  labor: [['Бригада демонтажу', 'Demoliční četa', '35000'], ['Бригада електрики та сантехніки', 'Elektroinstalatérská a instalatérská četa', '30000'], ['Бригада оздоблення', 'Dokončovací četa', '25000']],
  transport: [['Доставка матеріалів', 'Doprava materiálu', '3000'], ['Транспорт об’єкта', 'Doprava na stavbě', '2000']],
  other: [['Оренда обладнання', 'Pronájem vybavení', '6000'], ['Накладні витрати об’єкта', 'Režie stavby', '4000']],
} as const
export function populateExampleCosts(rows: Record<import('../types').CostSection, DraftRow[]>, projectId: string, nextId: () => number) {
  const next = { ...rows }
  for (const section of ['materials', 'labor', 'transport', 'other'] as const) {
    const prefix = `example-cost:${projectId}:${section}:`
    const linkedKey = section === 'transport' ? 'delivery' : section
    const hasLinked = rows.work.some(row => !!row.costs?.[linkedKey]?.trim() || (section === 'materials' && !!row.materialDetail && (!!row.materialDetail.manual?.trim() || row.materialDetail.items.length > 0)))
    if (hasLinked || rows[section].some(row => !row.stableId?.startsWith(prefix))) continue
    const additions = exampleCosts[section].flatMap(([description, , rate], index) => {
      const stableId = `${prefix}${index}`
      if (rows[section].some(row => row.stableId === stableId)) return []
      return [{ ...newWorkRow(nextId(), { description, unit: section === 'materials' ? 'pcs' : section === 'labor' ? 'hod.' : '' }), stableId, quantity: section === 'materials' || section === 'labor' ? '1' : '', rate, purchaser: section === 'materials' ? 'contractor' : '' }]
    })
    if (additions.length) next[section] = [...rows[section], ...additions]
  }
  return next
}
export function exampleCostName(row: DraftRow, language: Language): string {
  if (language !== 'cz' || !row.stableId?.startsWith('example-cost:')) return row.description
  for (const items of Object.values(exampleCosts)) for (const [ua, cz] of items) if (row.description === ua) return cz
  return row.description
}

// Group the unchanged historical row only while it retains its original category.
export function exampleSheetRows(rows: DraftRow[]): DraftRow[] {
  if (!rows.some(row => row.stableId?.startsWith('test-owner-03:'))) return rows
  return rows.map(row => row.stableId === originalId && !row.testGroup && row.category === 'Úklid' ? { ...row, testGroup: testGroups[2] } : row)
}
