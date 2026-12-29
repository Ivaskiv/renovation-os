/* «Агент розвитку» (sidebar): the company as a whole — which kinds of work earn and which lose (across every object,
   with the company's norms and crew), what to raise the price to, the money signals to act on today, who to ask
   for a review, and ready texts for new orders. Pure rules on the company's own data; no AI, nothing leaves the app.
   ДЕМО is never part of the advice. */
import { isDemoName } from './demoWorkspace'
import { normKey, rowProfit, THIN_PCT, typicalNorm, type ProfitRowInput } from './workProfit'

export type GrowthObject = { id: string; name: string; customer: string; contact: string; workStatus: string; estimateStatus: string; sentAt: string | null; rows: ProfitRowInput[]; accepted: boolean }
export type Crew = { rateKc: number | null; costPerHour: number | null; speed: number }
export type WorkKind = {
  key: string; name: string; unit: string; lump: boolean; objects: number; qty: number
  revenue: number; left: number | null; leftPct: number | null; avgPrice: number | null; fairPrice: number | null; noNorm: boolean
}
export const TARGET_PCT = 25

const lumpOf = (r: ProfitRowInput) => r.unit === 'паушально' || String(r.qty).trim() === ''

/* Every kind of work across approved objects. fairPrice = unit price that leaves TARGET_PCT after labor. */
export function workKinds(objects: GrowthObject[], norms: Record<string, number>, crew: Crew, demoMode = false): WorkKind[] {
  const map = new Map<string, WorkKind & { ids: Set<string>; cost: number; priced: number }>()
  for (const o of objects) {
    if (isDemoName(o.name) !== demoMode || o.estimateStatus !== 'approved') continue
    for (const r of o.rows) {
      const lump = lumpOf(r), key = normKey(r.name, r.unit, lump)
      const p = rowProfit(r, norms[key] ?? typicalNorm(r.name, r.unit), crew)
      if (p.status === 'skip') continue
      const k = map.get(key) ?? { key, name: r.name.trim(), unit: r.unit, lump, objects: 0, qty: 0, revenue: 0, left: null, leftPct: null, avgPrice: null, fairPrice: null, noNorm: false, ids: new Set<string>(), cost: 0, priced: 0 }
      k.ids.add(o.id); k.objects = k.ids.size
      k.qty += lump ? 1 : p.qty; k.revenue += p.revenue
      if (p.cost !== null) { k.cost += p.cost; k.priced += p.revenue } else k.noNorm = k.noNorm || p.status === 'no_norm'
      map.set(key, k)
    }
  }
  return [...map.values()].map(m => {
    const { cost, priced } = m
    const k: WorkKind = { key: m.key, name: m.name, unit: m.unit, lump: m.lump, objects: m.objects, qty: m.qty, revenue: m.revenue, left: null, leftPct: null, avgPrice: null, fairPrice: null, noNorm: m.noNorm }
    const left = priced > 0 ? priced - cost : null
    const leftPct = priced > 0 && left !== null ? Math.round(left / priced * 1000) / 10 : null
    const avgPrice = k.qty > 0 ? k.revenue / k.qty : null
    const costPerUnit = priced > 0 && k.qty > 0 ? cost / (k.qty * priced / k.revenue) : null
    const fairPrice = costPerUnit !== null ? Math.ceil(costPerUnit / (1 - TARGET_PCT / 100) / 10) * 10 : null
    return { ...k, left, leftPct, avgPrice, fairPrice }
  }).sort((a, b) => (b.left ?? -Infinity) - (a.left ?? -Infinity))
}

/* Best earners (by money left) and the ones to fix (thin or losing), worst first. */
export function workAdvice(kinds: WorkKind[]) {
  const priced = kinds.filter(k => k.leftPct !== null)
  return {
    best: priced.filter(k => (k.leftPct ?? 0) >= TARGET_PCT).slice(0, 5),
    fix: priced.filter(k => (k.leftPct ?? 0) < THIN_PCT).sort((a, b) => (a.leftPct ?? 0) - (b.leftPct ?? 0)).slice(0, 5),
    noNorm: kinds.filter(k => k.leftPct === null && k.noNorm).length,
  }
}

export type Signal = { kind: 'overdue' | 'waiting' | 'unsent'; text: [string, string]; projectId?: string; amountCents?: number }
type Inv = { projectId: string; projectName: string; amountCents: number; status: string; dueOn: string }

/* Money to act on today: overdue invoices, estimates without an answer for 5+ days, approved objects never invoiced. */
export function moneySignals(objects: GrowthObject[], invoices: Inv[], today: string, demoMode = false): Signal[] {
  const out: Signal[] = []
  const real = objects.filter(o => isDemoName(o.name) === demoMode)
  const late = invoices.filter(i => i.status === 'issued' && i.dueOn < today && isDemoName(i.projectName) === demoMode)
  if (late.length) out.push({ kind: 'overdue', amountCents: late.reduce((s, i) => s + i.amountCents, 0),
    text: [`Прострочені фактури: ${late.length}. Нагадайте замовникам про оплату.`, `Faktury po splatnosti: ${late.length}. Připomeňte zákazníkům platbu.`] })
  for (const o of real) {
    if (o.estimateStatus === 'sent' && o.sentAt && (Date.parse(today) - Date.parse(o.sentAt.slice(0, 10))) / 86400000 >= 5)
      out.push({ kind: 'waiting', projectId: o.id, text: [`«${o.name}»: кошторис без відповіді понад 5 днів. Зателефонуйте замовнику.`, `«${o.name}»: rozpočet bez odpovědi přes 5 dní. Zavolejte zákazníkovi.`] })
    if (o.estimateStatus === 'approved' && o.workStatus === 'in_progress' && !invoices.some(i => i.projectId === o.id && i.status !== 'cancelled'))
      out.push({ kind: 'unsent', projectId: o.id, text: [`«${o.name}»: роботи йдуть, а жодної фактури ще немає. Виставте аванс або фактуру за місяць.`, `«${o.name}»: práce běží, ale žádná faktura není. Vystavte zálohu nebo měsíční fakturu.`] })
  }
  return out
}

/* Customers to ask for a review: work accepted (signed handover) or finished, with a phone or e-mail. */
export function reviewCandidates(objects: GrowthObject[], demoMode = false) {
  return objects.filter(o => isDemoName(o.name) === demoMode && (o.accepted || o.workStatus === 'finished') && o.customer.trim())
    .map(o => ({ id: o.id, name: o.name, customer: o.customer, phone: phoneOf(o.contact), email: /[^\s,;]+@[^\s,;]+\.[a-z]{2,}/i.exec(o.contact)?.[0] ?? null }))
}
export function phoneOf(contact: string): string | null {
  const m = /(\+?\d[\d\s]{7,16}\d)/.exec(contact)
  if (!m) return null
  const d = m[1].replace(/\s/g, '')
  return d.startsWith('+') ? d : d.length === 9 ? '+420' + d : d
}

export function reviewMessage(lang: 'cz' | 'ua', customer: string, company: string, link: string): string {
  const first = customer.trim().split(/\s+/)[0] ?? ''
  return lang === 'cz'
    ? `Dobrý den${first ? ' ' + first : ''}, děkujeme, že jste si vybrali ${company}. Budeme moc rádi za krátké hodnocení naší práce${link ? ': ' + link : '.'} Pomůže nám to i dalším zákazníkům. Děkujeme!`
    : `Добрий день${first ? ', ' + first : ''}! Дякуємо, що обрали ${company}. Будемо дуже вдячні за короткий відгук про нашу роботу${link ? ': ' + link : '.'} Це допоможе нам і іншим замовникам. Дякуємо!`
}

export function leadPost(lang: 'cz' | 'ua', a: { company: string; city: string; phone: string; trades: string[]; done: number }): string {
  const trades = a.trades.filter(Boolean).slice(0, 6)
  return lang === 'cz'
    ? `${a.company} — rekonstrukce na klíč${a.city ? ' · ' + a.city + ' a okolí' : ''}.\n${trades.length ? 'Děláme: ' + trades.join(', ') + '.\n' : ''}${a.done ? `Dokončené zakázky: ${a.done}. ` : ''}Rozpočet zdarma, pevná cena ve smlouvě, předávací protokol a fotodokumentace.\n${a.phone ? 'Volejte: ' + a.phone : ''}`.trim()
    : `${a.company} — ремонт під ключ${a.city ? ' · ' + a.city + ' та околиці' : ''}.\n${trades.length ? 'Робимо: ' + trades.join(', ') + '.\n' : ''}${a.done ? `Завершених об’єктів: ${a.done}. ` : ''}Безкоштовний кошторис, фіксована ціна в договорі, протокол здачі та фотозвіт.\n${a.phone ? 'Телефон: ' + a.phone : ''}`.trim()
}

export const LEAD_PLACES: { name: string; url: string; note: [string, string] }[] = [
  { name: 'Nejřemeslníci.cz', url: 'https://www.nejremeslnici.cz', note: ['найбільша чеська біржа майстрів: заявки від замовників', 'největší burza řemeslníků: poptávky zákazníků'] },
  { name: 'Bazoš.cz · Služby', url: 'https://sluzby.bazos.cz', note: ['безкоштовні оголошення, оновлюйте раз на тиждень', 'inzerce zdarma, obnovujte jednou týdně'] },
  { name: 'Google Firemní profil', url: 'https://business.google.com', note: ['показ у Картах; сюди ведуть відгуки', 'zobrazení v Mapách; sem vedou recenze'] },
  { name: 'Facebook skupiny', url: 'https://www.facebook.com/groups/search/groups/?q=rekonstrukce', note: ['групи міста й «rekonstrukce»: публікуйте з фото', 'skupiny města a «rekonstrukce»: přidávejte s fotkami'] },
]
