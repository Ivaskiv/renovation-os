/* PILOT-3KK: a model capital renovation of a 3+kk flat (~70 m²) with a full electrical rewiring, to walk the whole
   path with a subcontractor. Named «ПІЛОТ · …» so it is never confused with a real order. Pure data, same document
   shape as the demo estimate. Prices are typical Prague 2026 starting points — the owner corrects them. */
import type { DraftRow, WorkingEstimate } from '../features/estimates/types'

export const PILOT_NAME = 'ПІЛОТ · Квартира 3+kk — капремонт'
type W = [category: string, description: string, quantity: string, unit: string, rate: string]
export const PILOT_WORKS: W[] = [
  ['Демонтаж', 'Демонтаж старої плитки', '45', 'м²', '180'],
  ['Демонтаж', 'Демонтаж старих підлог', '70', 'м²', '120'],
  ['Демонтаж', 'Вивіз будівельного сміття (контейнери)', '', '', '9000'],
  ['Електрика', 'Демонтаж старої електропроводки', '', '', '8000'],
  ['Електрика', 'Штроблення під кабель', '180', 'м', '90'],
  ['Електрика', 'Прокладання кабелю CYKY 3×2,5 (розетки)', '260', 'м', '45'],
  ['Електрика', 'Прокладання кабелю CYKY 3×1,5 (світло)', '180', 'м', '40'],
  ['Електрика', 'Монтаж підрозетників і розподільних коробок', '75', 'шт', '120'],
  ['Електрика', 'Новий розподільний щит з автоматами й ПЗВ', '1', 'шт', '14000'],
  ['Електрика', 'Підключення плити й духовки (380 В)', '2', 'шт', '900'],
  ['Електрика', 'Заземлення й вирівнювання потенціалів у ванній', '', '', '2500'],
  ['Електрика', 'Встановлення розеток і вимикачів', '60', 'шт', '150'],
  ['Електрика', 'Встановлення світильників', '14', 'шт', '350'],
  ['Ревізія', 'Вихідна ревізія (výchozí revize) — ревізійний технік', '', '', '6500'],
  ['Сантехніка', 'Нова розводка води й каналізації', '', '', '18000'],
  ['Стіни та стелі', 'Штукатурення стін', '60', 'м²', '350'],
  ['Стіни та стелі', 'Гіпсокартонна стеля', '20', 'м²', '450'],
  ['Стіни та стелі', 'Шпаклювання стін і стель', '220', 'м²', '160'],
  ['Стіни та стелі', 'Фарбування стін і стель', '280', 'м²', '70'],
  ['Підлоги', 'Вирівнювальна стяжка', '70', 'м²', '380'],
  ['Підлоги', 'Укладання вінілу', '62', 'м²', '280'],
  ['Підлоги', 'Монтаж плінтуса', '90', 'м', '90'],
  ['Ванна і туалет', 'Гідроізоляція', '14', 'м²', '350'],
  ['Ванна і туалет', 'Облицювання стін плиткою', '32', 'м²', '700'],
  ['Ванна і туалет', 'Укладання плитки на підлогу', '6', 'м²', '750'],
  ['Ванна і туалет', 'Монтаж інсталяції WC', '1', 'шт', '3500'],
  ['Ванна і туалет', 'Монтаж сантехніки (ванна, умивальник, змішувачі)', '5', 'шт', '1500'],
  ['Кухня і двері', 'Монтаж кухні', '', '', '9000'],
  ['Кухня і двері', 'Монтаж міжкімнатних дверей', '4', 'шт', '2200'],
  ['Завершення', 'Прибирання після ремонту', '', '', '5000'],
]
type C = [section: 'materials' | 'transport' | 'other', description: string, amount: string]
const COSTS: C[] = [
  ['materials', 'Електроматеріал: кабель, коробки, щит, автомати', '38000'], ['materials', 'Розетки, вимикачі, світильники', '16000'],
  ['materials', 'Сантехматеріал і сантехніка', '42000'], ['materials', 'Штукатурка, гіпсокартон, шпаклівка, фарба', '26000'],
  ['materials', 'Стяжка, вініл, плінтус', '31000'], ['materials', 'Плитка, клей, гідроізоляція', '24000'],
  ['transport', 'Доставка матеріалів', '6000'], ['other', 'Двері (4 шт)', '28000'],
]
const total = (w: W) => w[2] === '' ? Number(w[4]) : Number(w[2]) * Number(w[4])
export const pilotTotal = () => PILOT_WORKS.reduce((s, w) => s + total(w), 0)

export function pilotDocument(): WorkingEstimate {
  let id = 1
  const row = (r: Partial<DraftRow>): DraftRow => ({ id: id, stableId: 'pilot:' + id++, kind: 'item', description: '', quantity: '', unit: '', rate: '', purchaser: '', ...r })
  return {
    version: 1, source: null, contractPrice: String(pilotTotal()), taxMode: 'NON_PAYER', customColumns: [],
    rows: { work: PILOT_WORKS.map(([category, description, quantity, unit, rate]) => row({ category, description, quantity, unit, rate })),
      materials: COSTS.filter(c => c[0] === 'materials').map(c => row({ description: c[1], quantity: '1', rate: c[2], purchaser: 'contractor' })),
      transport: COSTS.filter(c => c[0] === 'transport').map(c => row({ description: c[1], quantity: '1', rate: c[2], purchaser: 'contractor' })),
      other: COSTS.filter(c => c[0] === 'other').map(c => row({ description: c[1], quantity: '1', rate: c[2], purchaser: 'contractor' })), labor: [] },
  } as unknown as WorkingEstimate
}
