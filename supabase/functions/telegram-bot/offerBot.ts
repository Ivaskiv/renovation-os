/* SUB-OFFER-01 in the bot. The owner offers a job from the app; the subcontractor gets it here:
   📋 Що робити? (his lines and HIS prices, never the customer's) → 👍 Цікаво → 📅 day to see the object → owner confirms →
   ✏️ Правка by text («+ Розетки 20 шт 150», «3: 80 шт 140», «- 5») → owner ✅/↩️ → 🤝 Погоджую on both sides → agreed.
   Every rule is in the database (sc_* functions); this file only turns answers into words and buttons. */
import { msName } from './subcontractBot.ts'

export type OfferLine = { n: number; description: string; quantity: number; unit: string; rate: number }
export type OfferView = { status: string; id?: string; title?: string; project?: string; address?: string | null; start?: string | null; state?: string | null; sc_status?: string
  price?: number; version?: number; sub_ok?: boolean; owner_ok?: boolean; visit_on?: string | null; visit_confirmed?: boolean; pending?: number; lines?: OfferLine[]
  milestones?: { title: string; due: string | null; price: number }[] }
type R = { status: string }
export type OfferDeps = {
  view: (chatId: number, sub: string) => Promise<OfferView>
  answer: (chatId: number, sub: string, yes: boolean) => Promise<R>
  visit: (chatId: number, sub: string, day: string) => Promise<R>
  change: (chatId: number, sub: string, e: Edit) => Promise<R>
  decide: (chatId: number, change: string, accept: boolean) => Promise<R & { price?: number; version?: number }>
  ok: (chatId: number, sub: string) => Promise<R>
  state: (chatId: number, sub: string) => Promise<void>
  take: (chatId: number) => Promise<string | null>
  ownerChange: (chatId: number, change: string, accept: boolean) => Promise<R & { price?: number; version?: number }>
  ownerOk: (chatId: number, sub: string) => Promise<R>
  ownerVisit: (chatId: number, sub: string) => Promise<R & { day?: string }>
  today?: () => string
}
export type Edit = { kind: 'add' | 'change' | 'remove'; line: number | null; description: string | null; quantity: number | null; unit: string | null; rate: number | null }
type Reply = { text: string; extra?: Record<string, unknown> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const kc = (c: number) => Math.round(c / 100).toLocaleString('cs-CZ').replace(/\s/g, '\u00a0') + '\u00a0Kč'
const dm = (iso: string | null | undefined) => iso ? iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' : '—'
const q = (n: number) => String(Number(n)).replace('.', ',')
const UNITS = /^(шт|ks|м²|м2|m2|m²|м|m|м\.п\.|кг|kg|год|h|паушально|kpl|компл)\.?$/i
const num = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))
const kb = (rows: { text: string; callback_data: string }[][]) => ({ reply_markup: { inline_keyboard: rows } })

/* «+ Розетки додаткові 20 шт 150» · «3: 80 шт 140» · «3 ціна 140» · «- 5» → one proposal (null = not understood) */
export function parseEdit(raw: string): Edit | null {
  const t = raw.trim().replace(/\s+/g, ' ')
  const rm = /^(?:-|–|—|прибрати|видалити|убрати)\s*№?\s*(\d{1,3})$/i.exec(t)
  if (rm) return { kind: 'remove', line: Number(rm[1]), description: null, quantity: null, unit: null, rate: null }
  const add = /^(?:\+|додати|додай)\s*(.+?)\s+(\d[\d\s]*(?:[.,]\d+)?)\s*([^\d\s]+)?\s*(?:по|×|x|\*)?\s*(\d[\d\s]*(?:[.,]\d+)?)\s*(?:kč|кч|крон\p{L}*|czk)?$/iu.exec(t)
  if (add) {
    const unit = add[3] && UNITS.test(add[3]) ? add[3].replace(/\.$/, '') : 'шт'
    if (add[3] && !UNITS.test(add[3])) return null
    return { kind: 'add', line: null, description: add[1].slice(0, 200), quantity: num(add[2]), unit, rate: Math.round(num(add[4]) * 100) }
  }
  const ch = /^№?\s*(\d{1,3})\s*[:.)-]?\s+(.+)$/.exec(t)
  if (ch) {
    const rest = ch[2], rate = /(?:ціна|cena|по|×|x)\s*(\d[\d\s]*(?:[.,]\d+)?)/i.exec(rest)
    const qty = /(?:^|\s)(\d[\d\s]*(?:[.,]\d+)?)\s*([^\d\s]+)?/.exec(rate ? rest.slice(0, rate.index) : rest)
    const two = !rate ? /^(\d[\d\s]*(?:[.,]\d+)?)\s*([^\d\s]+)?\s+(\d[\d\s]*(?:[.,]\d+)?)\s*(?:kč|кч)?$/i.exec(rest) : null
    if (two) return { kind: 'change', line: Number(ch[1]), description: null, quantity: num(two[1]), unit: two[2] && UNITS.test(two[2]) ? two[2] : null, rate: Math.round(num(two[3]) * 100) }
    if (!qty && !rate) return null
    return { kind: 'change', line: Number(ch[1]), description: null, quantity: qty ? num(qty[1]) : null, unit: qty?.[2] && UNITS.test(qty[2]) ? qty[2] : null, rate: rate ? Math.round(num(rate[1]) * 100) : null }
  }
  return null
}

/* One message may hold several edits: one per line (or «;»), with bullets, «додати:» / «змінити рядок 3:» words
   and «…» quotes — e.g. the owner pastes the help text back. Lines that are not edits are returned as `bad`. */
export function parseEdits(raw: string): { edits: Edit[]; bad: string[] } {
  const edits: Edit[] = [], bad: string[] = []
  for (const part of raw.split(/\n|;/)) {
    let t = part.trim().replace(/^[•·▪*]\s*/, '')
    if (!t) continue
    const quoted = /«([^»]+)»|"([^"]+)"/.exec(t)
    if (quoted) t = (quoted[1] ?? quoted[2]).trim()
    else t = t.replace(/^(?:змінити|змінити рядок|рядок|row|řádek)\s+(?=№?\d)/i, '').replace(/^(прибрати|видалити|убрати)\s+рядок\s+/i, '$1 ').replace(/^(додати|додай)\s*:\s*/i, '$1 ')
    const e = parseEdit(t)
    if (e) edits.push(e); else bad.push(part.trim().slice(0, 60))
  }
  return { edits, bad }
}

export function scopeText(v: OfferView): string {
  const lines = (v.lines ?? []).map(l => `${l.n}. ${l.description} — ${q(l.quantity)} ${l.unit} × ${kc(l.rate)} = ${kc(Math.round(l.quantity * l.rate))}`)
  const ms = (v.milestones ?? []).map(m => `• ${msName(m.title, 'ua')} — до ${dm(m.due)} · ${kc(m.price)}`)
  const who = v.sub_ok && v.owner_ok ? '🤝 погоджено обома' : v.sub_ok ? '✓ ви погодили, чекаємо власника' : v.owner_ok ? '✓ власник погодив, ваше слово' : 'ще не погоджено'
  return [`📋 «${v.project}»${v.address ? ' · ' + v.address : ''}`, `🔧 ${v.title}${v.start ? ' · старт ~' + dm(v.start) : ''}`, '', ...lines, '', `💰 Разом для вас: ${kc(v.price ?? 0)} · версія ${v.version}`,
    ...(ms.length ? ['', 'Етапи:', ...ms] : []), '', `Стан: ${who}${v.pending ? ` · правок на розгляді: ${v.pending}` : ''}`].join('\n').slice(0, 4000)
}
const EDIT_HELP = 'Напишіть правку (можна кілька — кожну з нового рядка):\n• додати: «+ Розетки додаткові 20 шт 150»\n• змінити рядок 3: «3: 80 шт 140» або «3 ціна 140»\n• прибрати рядок 5: «- 5»\nНомери рядків — у «📋 Мій кошторис».'

function days(today: string): { text: string; callback_data: string }[][] {
  const out: { text: string; callback_data: string }[] = [], names = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
  const d = new Date(today + 'T12:00:00Z')
  for (let i = 1; out.length < 6 && i < 14; i++) {
    const x = new Date(d.getTime() + i * 86400000)
    if (x.getUTCDay() === 0) continue
    const iso = x.toISOString().slice(0, 10)
    out.push({ text: `${names[x.getUTCDay()]} ${dm(iso)}`, callback_data: iso.replace(/-/g, '') })
  }
  return [out.slice(0, 3), out.slice(3, 6)]
}

function actions(v: OfferView, sub: string): { text: string; callback_data: string }[][] {
  if (v.sc_status !== 'sent') return []
  const rows: { text: string; callback_data: string }[][] = []
  if (!v.visit_on && v.state !== 'declined') rows.push([{ text: '📅 Обрати день огляду', callback_data: 'j:d:' + sub }])
  rows.push([{ text: '✏️ Правка', callback_data: 'j:e:' + sub }, { text: '🤝 Погоджую кошторис', callback_data: 'j:a:' + sub }])
  return rows
}

export async function handleOfferCallback(d: OfferDeps, chatId: number, data: string): Promise<Reply[]> {
  const [, kind, id, extra] = data.split(':')
  if (!id || !UUID.test(id)) return [{ text: 'Кнопка застаріла.' }]
  const who = data.startsWith('o:') ? 'owner' : 'sub'
  if (who === 'owner') {
    if (kind === 'ca' || kind === 'cr') {
      const r = await d.ownerChange(chatId, id, kind === 'ca')
      return [{ text: r.status === 'accepted' ? `✅ Правку прийнято. Ціна підряду тепер ${kc(r.price ?? 0)} (версія ${r.version}). Якщо це змінює роботи для замовника — перенесіть у його кошторис у застосунку.`
        : r.status === 'rejected' ? '↩️ Правку не прийнято. Підрядник отримав відповідь.' : r.status === 'already' ? 'Цю правку вже вирішено.' : 'Не вдалося.' }]
    }
    if (kind === 'sa') {
      const r = await d.ownerOk(chatId, id)
      return [{ text: r.status === 'agreed' ? '🤝 Погоджено обома. Надрукуйте договір у застосунку; роботи — після погодження кошторису замовником.'
        : r.status === 'ok' ? '👍 Ви погодили. Тепер підрядник має теж натиснути «🤝 Погоджую» — йому надіслано.' : r.status === 'pending' ? 'Спершу вирішіть правки, що на розгляді.' : 'Не вдалося.' }]
    }
    if (kind === 'vc') {
      const r = await d.ownerVisit(chatId, id)
      return [{ text: r.status === 'ok' ? `✅ Огляд ${dm(r.day)} підтверджено. Підрядник отримав адресу.` : r.status === 'already' ? 'Вже підтверджено.' : 'Не вдалося.' }]
    }
    return [{ text: 'Невідома дія.' }]
  }
  if (kind === 'ca' || kind === 'cr') {
    const r = await d.decide(chatId, id, kind === 'ca')
    return [{ text: r.status === 'accepted' ? `✅ Погоджено. Разом для вас: ${kc(r.price ?? 0)} (версія ${r.version}).` : r.status === 'rejected' ? '↩️ Відхилено. Власник отримав відповідь.' : r.status === 'already' ? 'Цю правку вже вирішено.' : 'Не вдалося.' }]
  }
  if (kind === 'n') { const r = await d.answer(chatId, id, false); return [{ text: r.status === 'ok' ? 'Зрозуміло, дякую. Власник отримав відповідь.' : 'Пропозиція вже неактуальна.' }] }
  if (kind === 'y' || kind === 'd') {
    if (kind === 'y') { const r = await d.answer(chatId, id, true); if (r.status !== 'ok') return [{ text: 'Пропозиція вже неактуальна.' }] }
    const today = d.today?.() ?? new Date().toISOString().slice(0, 10)
    return [{ text: (kind === 'y' ? '👍 Чудово! ' : '') + 'Коли зможете подивитися об’єкт?', extra: kb(days(today).map(r => r.map(b => ({ text: b.text, callback_data: `j:v:${id}:${b.callback_data}` })))) }]
  }
  if (kind === 'v') {
    if (!/^\d{8}$/.test(extra ?? '')) return [{ text: 'Кнопка застаріла.' }]
    const day = `${extra!.slice(0, 4)}-${extra!.slice(4, 6)}-${extra!.slice(6)}`
    const r = await d.visit(chatId, id, day)
    return [{ text: r.status === 'ok' ? `📅 ${dm(day)} — передано власнику. Щойно підтвердить, я надішлю адресу.` : 'Цей день не підходить або пропозиція неактуальна.' }]
  }
  if (kind === 'w') {
    const v = await d.view(chatId, id)
    if (v.status !== 'ok') return [{ text: 'Пропозиція недоступна.' }]
    return [{ text: scopeText(v), extra: kb(actions(v, id)) }]
  }
  if (kind === 'e') { await d.state(chatId, id); return [{ text: EDIT_HELP }] }
  if (kind === 'a') {
    const r = await d.ok(chatId, id)
    return [{ text: r.status === 'agreed' ? '🤝 Погоджено обома! Власник підготує договір. Роботи почнуться після погодження кошторису замовником — я напишу.'
      : r.status === 'ok' ? '👍 Ви погодили цю версію. Тепер власник має теж погодити її зі свого боку — як тільки погодить, я напишу.' : r.status === 'pending' ? 'Спершу має бути вирішено правки, що на розгляді.' : 'Пропозиція вже неактуальна.' }]
  }
  return [{ text: 'Невідома дія.' }]
}

/* null = this chat is not editing an offer right now */
export async function handleOfferText(d: OfferDeps, chatId: number, text: string): Promise<Reply[] | null> {
  const sub = await d.take(chatId)
  if (!sub) return null
  const { edits, bad } = parseEdits(text)
  if (!edits.length) { await d.state(chatId, sub); return [{ text: 'Не зрозуміла правку.\n' + EDIT_HELP }] }
  let r: { status: string } = { status: 'ok' }, sent = 0
  for (const e of edits) { r = await d.change(chatId, sub, e); if (r.status !== 'ok') break; sent++ }
  if (sent && (r.status === 'ok' || edits.length > 1)) {
    await d.state(chatId, sub)
    const head = edits.length > 1 ? `📨 Передано власнику правок: ${sent} з ${edits.length}.` + (bad.length ? ` Не зрозуміла: ${bad.join(' | ')}.` : '') + (r.status === 'no_line' ? ' Одного номера рядка немає — див. «📋 Мій кошторис».' : '') : '📨 Правку передано власнику.'
    return [{ text: head + ' Можна написати ще або:', extra: kb([[{ text: '📋 Мій кошторис', callback_data: 'j:w:' + sub }, { text: '🤝 Погоджую кошторис', callback_data: 'j:a:' + sub }]]) }]
  }
  if (r.status === 'no_line') { await d.state(chatId, sub); return [{ text: 'Немає рядка з таким номером. Подивіться номери в «📋 Мій кошторис».', extra: kb([[{ text: '📋 Мій кошторис', callback_data: 'j:w:' + sub }]]) }] }
  return [{ text: r.status === 'closed' ? 'Кошторис уже погоджено — правки тепер лише як «🔧 Додаткова робота».' : 'Не вдалося передати правку.' }]
}
