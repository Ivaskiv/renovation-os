/* MSG-01: the owner writes to a customer in Ukrainian — by text or voice: «Замовнику: завтра о 8:00 приїде електрик…».
   The bot picks the object (asks if there are several), translates into the customer's language, runs the checks of
   _shared/translateCheck.ts and shows the card. Nothing reaches the customer before «Надіслати». A failed check stops
   the normal button: the owner fixes the text or presses «Надіслати все одно». A sent message appears on the customer's
   portal; the WhatsApp button carries the same Czech text. Customer replies come with «🌐 Перекласти» (k:t:<uuid>). */
import { allOk, checkTranslation, type Check } from '../_shared/translateCheck.ts'
import { packId, unpackId } from './workerNext.ts'

export type ClientProject = { id: string; name: string; customer: string | null; phone: string | null; lang: 'ua' | 'cz' }
export type ClientDeps = {
  projects: (chatId: number) => Promise<ClientProject[]>
  draftPut: (chatId: number, body: string) => Promise<void>
  draftTake: (chatId: number) => Promise<string | null>
  translate: (text: string, to: 'cz' | 'ua') => Promise<{ text: string; back: string }>
  save: (chatId: number, project: string, src: string, out: string, checks: Check[]) => Promise<{ status: string; id?: string }>
  send: (chatId: number, msg: string) => Promise<{ status: string; project?: string; phone?: string | null; text?: string; lang?: string }>
  incoming: (chatId: number, msg: string) => Promise<{ status: string; text?: string; project?: string; customer?: string | null } | null>
}
type Reply = { text: string; extra?: Record<string, unknown> }

const PREFIX = /^\s*(?:замовнику|замовниці|клієнту|клієнтці|напиши замовнику|напиши клієнту|zákazníkovi|zakaznikovi)\s*[:,.—–-]?\s*([\s\S]{2,})$/i
export const parseClientMsg = (text: string): string | null => PREFIX.exec(text)?.[1]?.trim() ?? null
export const waLink = (phone: string | null | undefined, text: string) => {
  const digits = (phone ?? '').split(',')[0].replace(/\D/g, '')
  return digits.length >= 9 ? 'https://wa.me/' + digits + '?text=' + encodeURIComponent(text) : null
}
const LANG = { cz: 'чеською', ua: 'українською' } as const

async function compose(d: ClientDeps, chatId: number, p: ClientProject, body: string): Promise<Reply[]> {
  let out = body, checks: Check[] = []
  if (p.lang !== 'ua') {
    let t: { text: string; back: string }
    try { t = await d.translate(body, 'cz') } catch { return [{ text: 'Перекладач зараз недоступний. Спробуйте за хвилину — нічого не надіслано.' }] }
    out = t.text; checks = checkTranslation(body, t.text, t.back, 'cz')
  }
  const r = await d.save(chatId, p.id, body, out, checks)
  if (r.status !== 'ok' || !r.id) return [{ text: 'Не вдалося підготувати повідомлення. Спробуйте ще раз.' }]
  const ok = allOk(checks), id = packId(r.id)
  const lines = [`📨 «${p.name}»${p.customer ? ' · ' + p.customer : ''} · ${LANG[p.lang]}`, '', p.lang === 'ua' ? 'Замовник побачить:' : 'Замовник побачить (чеською):', out, '',
    ...checks.map(c => (c.ok ? '✓ ' : '✕ ') + c.detail), ...(ok ? [] : ['', 'Перевірка знайшла розбіжність. Виправте й напишіть знову «Замовнику: …» або надішліть усе одно.'])]
  return [{ text: lines.join('\n').slice(0, 4000), extra: { reply_markup: { inline_keyboard: [[
    ok ? { text: '✅ Надіслати', callback_data: 'k:s:' + id } : { text: '⚠️ Надіслати все одно', callback_data: 'k:f:' + id },
    { text: '✖ Скасувати', callback_data: 'k:x' }]] } } }]
}

export async function handleClientText(d: ClientDeps, chatId: number, body: string): Promise<Reply[]> {
  const list = await d.projects(chatId)
  if (!list.length) return [{ text: 'Немає об’єктів, де замовник уже отримав кошторис. Спершу надішліть кошторис — тоді можна писати замовнику.' }]
  if (list.length === 1) return compose(d, chatId, list[0], body)
  await d.draftPut(chatId, body)
  return [{ text: 'Якому замовнику?', extra: { reply_markup: { inline_keyboard: [...list.slice(0, 8).map(p => [{ text: (p.name + (p.customer ? ' · ' + p.customer : '')).slice(0, 60), callback_data: 'k:p:' + packId(p.id) }]),
    [{ text: '✖ Скасувати', callback_data: 'k:x' }]] } } }]
}

export async function handleClientCallback(d: ClientDeps, chatId: number, data: string): Promise<Reply[]> {
  const [, kind, a] = data.split(':')
  if (kind === 'x') { await d.draftTake(chatId); return [{ text: 'Скасовано. Замовнику нічого не надіслано.' }] }
  if (kind === 'p') {
    const id = unpackId(a ?? ''), body = await d.draftTake(chatId)
    const p = id ? (await d.projects(chatId)).find(x => x.id === id) : undefined
    if (!p || !body) return [{ text: 'Ця картка вже неактуальна. Напишіть ще раз: «Замовнику: …».' }]
    return compose(d, chatId, p, body)
  }
  if (kind === 's' || kind === 'f') {
    const id = unpackId(a ?? '')
    if (!id) return [{ text: 'Кнопка застаріла.' }]
    const r = await d.send(chatId, id)
    if (r.status === 'already') return [{ text: 'Це повідомлення вже надіслано.' }]
    if (r.status !== 'ok') return [{ text: 'Не вдалося надіслати.' }]
    const wa = waLink(r.phone, r.text ?? '')
    return [{ text: `✅ Надіслано: «${r.project}». Замовник бачить його на своїй сторінці.${wa ? '\nЩоб він побачив одразу — надішліть і в WhatsApp:' : ''}`,
      ...(wa ? { extra: { reply_markup: { inline_keyboard: [[{ text: '↗️ Надіслати в WhatsApp', url: wa }]] } } } : {}) }]
  }
  if (kind === 't') {
    const id = /^[0-9a-f-]{36}$/.test(a ?? '') ? a : null
    const m = id ? await d.incoming(chatId, id) : null
    if (!m || m.status !== 'ok' || !m.text) return [{ text: 'Повідомлення не знайдено.' }]
    let t: { text: string; back: string }
    try { t = await d.translate(m.text, 'ua') } catch { return [{ text: 'Перекладач зараз недоступний. Спробуйте за хвилину.' }] }
    return [{ text: `🌐 ${m.customer || 'Замовник'} · «${m.project}» — переклад:\n${t.text}\n\nОригінал: ${m.text}`.slice(0, 4000) }]
  }
  return [{ text: 'Невідома дія.' }]
}
