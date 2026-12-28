/* DEMO-01: one realistic object to learn the whole platform — estimate with costs, a crew of three, a schedule (past and
   next weeks), a timesheet for the past days, an advance paid and a monthly invoice waiting. Built here (pure, testable),
   saved by create_demo_workspace(); everything is named «ДЕМО · …» and never counted anywhere. */
import type { DraftRow, WorkingEstimate } from '../features/estimates/types'

export const DEMO_PREFIX = 'ДЕМО · '
export const isDemoName = (name: string | null | undefined) => String(name ?? '').startsWith('ДЕМО')

type Work = [category: string, description: string, quantity: string, unit: string, rate: string]
const WORKS: Work[] = [
  ['Ванна кімната', 'Демонтаж старої плитки', '24', 'м²', '180'],
  ['Ванна кімната', 'Облицювання стін плиткою', '24', 'м²', '650'],
  ['Ванна кімната', 'Укладання плитки на підлогу', '6', 'м²', '700'],
  ['Ванна кімната', 'Монтаж сантехніки', '4', 'шт', '1200'],
  ['Стіни та стелі', 'Монтаж гіпсокартону', '40', 'м²', '300'],
  ['Стіни та стелі', 'Шпаклювання стін', '120', 'м²', '160'],
  ['Стіни та стелі', 'Фарбування стін і стель', '180', 'м²', '70'],
  ['Підлоги', 'Укладання вінілу', '45', 'м²', '280'],
  ['Електрика', 'Монтаж розеток і вимикачів', '18', 'шт', '350'],
  ['Завершення', 'Прибирання після ремонту', '', '', '5000'],
]
/* Day norms for the demo only (never written to the company's norms). */
export const DEMO_NORMS: Record<string, number> = {
  'демонтаж старої плитки|м²': 20, 'облицювання стін плиткою|м²': 8, 'укладання плитки на підлогу|м²': 10, 'монтаж сантехніки|шт': 2,
  'монтаж гіпсокартону|м²': 16, 'шпаклювання стін|м²': 25, 'фарбування стін і стель|м²': 80, 'укладання вінілу|м²': 30,
  'монтаж розеток і вимикачів|шт': 12, 'прибирання після ремонту|lump': 1,
}
type Cost = [section: 'materials' | 'transport' | 'labor' | 'other', description: string, amount: string]
const COSTS: Cost[] = [
  ['materials', 'Плитка, клей, затирка', '18500'], ['materials', 'Гіпсокартон, профілі, шурупи', '9200'],
  ['materials', 'Шпаклівка, фарба, ґрунт', '7800'], ['materials', 'Вініл і підкладка', '12600'], ['materials', 'Розетки, вимикачі, кабель', '4300'],
  ['transport', 'Доставка матеріалів', '2500'], ['other', 'Вивіз сміття (контейнер)', '4500'],
]
export const DEMO_MEMBERS = [
  { name: 'Ігор Ткач', trade: 'плиточник', phone: '+420 777 000 101', rate_cents: 28000, speed: 1.2, engagement: 'osvc' },
  { name: 'Олег Бондар', trade: 'гіпсокартонник', phone: '+420 777 000 102', rate_cents: 24000, speed: 1, engagement: 'dpp' },
  { name: 'Марек Новак', trade: 'підсобник', phone: '+420 777 000 103', rate_cents: 18000, speed: 0.8, engagement: 'hpp' },
]

const dayOf = (today: string, offset: number) => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + offset); return d }
const weekday = (today: string, offset: number) => { const w = dayOf(today, offset).getUTCDay(); return w !== 0 && w !== 6 }
const workTotal = (w: Work) => w[2] === '' ? Number(w[4]) : Number(w[2]) * Number(w[4])

export function demoDocument(): WorkingEstimate & { demoNorms: Record<string, number> } {
  let id = 1
  const row = (r: Partial<DraftRow>): DraftRow => ({ id: id, stableId: 'demo:' + id++, kind: 'item', description: '', quantity: '', unit: '', rate: '', purchaser: '', ...r })
  const work = WORKS.map(([category, description, quantity, unit, rate]) => row({ category, description, quantity, unit, rate }))
  const section = (k: Cost[0]) => COSTS.filter(c => c[0] === k).map(c => row({ description: c[1], quantity: '1', rate: c[2], purchaser: 'contractor' }))
  const laborEstimate = 26000
  return {
    version: 1, source: null, contractPrice: String(WORKS.reduce((s, w) => s + workTotal(w), 0)), taxMode: 'NON_PAYER', customColumns: [],
    rows: { work, materials: section('materials'), transport: section('transport'), other: section('other'),
      labor: [row({ description: 'Робота бригади (детально — «Скільки лишається»)', quantity: '1', rate: String(laborEstimate), purchaser: 'contractor' })] },
    demoNorms: DEMO_NORMS,
  } as unknown as WorkingEstimate & { demoNorms: Record<string, number> }
}

/* today = 'YYYY-MM-DD' in Prague. Schedule: 2 weeks back (worked) + 3 weeks ahead, weekdays only. */
export function demoPayload(today: string) {
  const document = demoDocument()
  const contract = Math.round(Number(document.contractPrice) * 100)
  const assignments: { m: number; day: number; note?: string }[] = [], worklogs: { m: number; day: number; hours: number }[] = []
  for (let day = -14; day <= 21; day++) {
    if (!weekday(today, day)) continue
    const dow = dayOf(today, day).getUTCDay()
    const crew = [0, 1, ...(dow === 1 || dow === 3 || dow === 5 ? [2] : [])]
    for (const m of crew) {
      assignments.push({ m, day, ...(day === 1 && m === 0 ? { note: 'Ключі в сусідки, кв. 12' } : {}) })
      if (day < 0) worklogs.push({ m, day, hours: m === 2 ? 8 : 9 })
    }
  }
  const t = dayOf(today, 0), prev = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1)).toISOString().slice(0, 10)
  return {
    project: { name: 'Квартира Прага 9', customer_name: 'Яна Новакова', customer_contact: '+420 777 000 111, jana@example.cz', address: 'Cukrovarská 12, Praha 9',
      type: 'Ремонт квартири під ключ', description: 'Ванна кімната, стіни й стелі, підлоги, електрика. Демо-об’єкт для знайомства з програмою.',
      start_day: -14, end_day: 30, contract_cents: contract },
    document,
    members: DEMO_MEMBERS,
    assignments,
    worklogs,
    invoices: [
      { kind: 'advance', title: 'Záloha 30 %', amount_cents: Math.round(contract * 0.3 / 100) * 100, issued_day: -18, due_days: 7, paid_day: -15 },
      { kind: 'progress', title: 'Průběžná faktura za ' + prev.slice(5, 7) + '/' + prev.slice(0, 4), amount_cents: Math.round(contract * 0.25 / 100) * 100, issued_day: -3, due_days: 14, period_month: prev },
    ],
  }
}
