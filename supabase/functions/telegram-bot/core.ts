import { handleCallback, handleOwnerInput, VOICE_HINT, type VoiceDeps } from './voice.ts'
import { handleFile, handleFileCallback, type FileDeps } from './files.ts'
import { keyboard, langOf, PROFILE, ROLE_HELP, welcome, type Who } from './welcome.ts'
import { isShiftText, shiftCallback, shiftKeyboard, shiftReplies, type ShiftCall } from './shifts.ts'
import { handleScCallback, handleScText, scKeyboard, type ScDeps } from './subcontractBot.ts'

/* Owner bot (TELEGRAM-01). One bot, one event stream: project_events → owner chats; a daily digest at 7:00 Prague.
   Everything that touches data goes through the Store (service-role RPCs), so this file stays testable. */
type TelegramUpdate = { update_id?: unknown
  message?: { text?: unknown; chat?: { id?: unknown; type?: unknown }; from?: { id?: unknown; first_name?: unknown; language_code?: unknown }; contact?: { phone_number?: unknown; user_id?: unknown }; voice?: { file_id?: unknown; duration?: unknown }
    photo?: { file_id?: unknown; file_size?: unknown }[]; document?: { file_id?: unknown; mime_type?: unknown; file_size?: unknown }; caption?: unknown }
  callback_query?: { id?: unknown; data?: unknown; from?: { language_code?: unknown }; message?: { message_id?: unknown; chat?: { id?: unknown; type?: unknown } } } }
type Settings = { secret: string; miniAppUrl: string }
type TelegramCall = (method: string, body: Record<string, unknown>) => Promise<void>

export type Digest = { company: string; date: string; overdue: Inv[]; due_soon: Inv[]; waiting_approval: { project: string; sent_at: string }[]; crew_today: { project: string; people: string }[]; no_crew: string[]; idle: string[] }
type Inv = { number: string; project: string; amount_cents: number; due_on: string }
export type PendingEvent = { event_id: number; chat_id: number; kind: string; payload: Record<string, unknown>; created_at: string }
export type CrewInvite = { name: string; company: string } | null
export type CrewLink = { status: 'linked' | 'mismatch' | 'no_invite'; name?: string; company?: string }
export type CrewEvening = { chat_id: number; member_name: string; company: string; work_date: string; project_name: string; project_address: string | null; note: string | null }
export type Store = {
  consumeLink: (code: string, chatId: number) => Promise<string | null>
  unlink: (chatId: number) => Promise<number>
  digest: (chatId: number) => Promise<Digest[]>
  claimInvite?: (code: string, chatId: number) => Promise<CrewInvite>
  confirmContact?: (chatId: number, phone: string) => Promise<CrewLink>
  unlinkCrew?: (chatId: number) => Promise<number>
  whoami?: (chatId: number) => Promise<Who>
  adminReview?: (chatId: number, request: string, approve: boolean) => Promise<{ status: string; company?: string }>
  tasks?: (chatId: number) => Promise<{ computed_at: string; tasks: { key: string; ua: string; cz: string }[] } | null>
  shift?: ShiftCall
}
export type NotifyStore = {
  pending: () => Promise<PendingEvent[]>
  markNotified: (ids: number[]) => Promise<void>
  linkedChats: () => Promise<number[]>
  digest: (chatId: number) => Promise<Digest[]>
  crewEvening?: () => Promise<CrewEvening[]>
  tasks?: (chatId: number) => Promise<{ computed_at: string; tasks: { key: string; ua: string; cz: string }[] } | null>
  outbox?: () => Promise<{ id: number; chat_id: number; text: string; markup: unknown }[]>
  markOutbox?: (ids: number[]) => Promise<void>
}

const KEYBOARD = { keyboard: [[{ text: 'Сьогодні' }]], resize_keyboard: true }
/* MINIAPP-01: the web app opens inside Telegram (menu button + inline button). Telegram signs the user, so no login. */
export const DEFAULT_APP_URL = 'https://renovation-os-iota.vercel.app/'
export function appUrl(raw: string): string | null {
  let url: URL | null = null
  try { url = new URL(raw || DEFAULT_APP_URL) } catch { url = null }
  return url && url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : null
}
export const APP_BUTTON = (url: string, text = '📱 Відкрити застосунок') => ({ inline_keyboard: [[{ text, web_app: { url } }]] })
export const MENU_BUTTON = (url: string) => ({ type: 'web_app', text: '📱 Застосунок', web_app: { url } })
const INTRO = 'Я Рулетка — помічниця будівельної фірми. Напишіть мені в особисті повідомлення.'
const LINKED = (company: string) => `Підключено: ${company}.\nСюди приходитимуть погодження кошторисів, рахунки, оплати й прострочки, а щодня о 7:00 — зведення дня.\nСьогодні — зведення зараз · /stop — відключити.`
const NOT_LINKED = 'Я вас ще не знаю 🙂 Власнику: застосунок → «Кабінет власника» → «Підключити Telegram». Працівнику: попросіть у власника запрошення.'
export function startFromPaste(text: string): string {
  const m = /^(?:https?:\/\/)?t\.me\/[A-Za-z0-9_]+\?start=((?:inv|link)_[A-Za-z0-9]{16,64})\s*$/i.exec(text) ?? /^((?:inv|link)_[A-Za-z0-9]{16,64})$/.exec(text)
  return m ? '/start ' + m[1] : text
}
export const WORKER_HINT = {
  ua: 'Я вас знаю 👷 Тут: «▶️ Почати зміну» і «⏹ Завершити зміну» внизу, графік — кнопкою «📱 Застосунок». З іншими питаннями пишіть власнику.',
  cz: 'Znám vás 👷 Tady: „▶️ Začít směnu“ a „⏹ Ukončit směnu“ dole, rozvrh — tlačítkem „📱 Aplikace“. S jinými dotazy pište majiteli.',
} as const
const FALLBACK = 'Команди: «Сьогодні» — зведення дня, /app — відкрити застосунок, /stop — відключити сповіщення.\n' + VOICE_HINT

export const kc = (cents: unknown) => typeof cents === 'number' && Number.isFinite(cents) ? Math.round(cents / 100).toLocaleString('cs-CZ').replace(/\u00a0/g, ' ') + ' Kč' : '—'
export const dm = (iso: unknown) => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.' : ''
const name = (p: Record<string, unknown>) => typeof p.name === 'string' && p.name ? '«' + p.name + '»' : 'об\'єкт'

/* One line per event; unknown kinds are skipped (null) rather than sent raw. */
export function formatEvent(kind: string, p: Record<string, unknown>): string | null {
  switch (kind) {
    case 'lifecycle.send': return `📤 ${name(p)}: кошторис v${p.version} надіслано замовнику (${kc(p.price_cents)}).`
    case 'lifecycle.approve': return `✅ ${name(p)}: замовник погодив кошторис v${p.version} — ${kc(p.price_cents)}. Наступне: аванс і закупівля.`
    case 'lifecycle.reject': return `❌ ${name(p)}: замовник відхилив кошторис v${p.version}. Потрібна нова версія.`
    case 'lifecycle.reopen': return `✏️ ${name(p)}: відкрито нову версію кошторису v${p.version}.`
    case 'lifecycle.start': return `🔨 ${name(p)}: роботи почато.`
    case 'lifecycle.finish': return `🏁 ${name(p)}: роботи завершено. Не забудьте фінальний рахунок.`
    case 'invoice.issued': return `🧾 ${name(p)}: виставлено рахунок ${p.number} на ${kc(p.amount_cents)}, строк до ${dm(p.due_on)}.`
    case 'invoice.paid': return `💰 ${name(p)}: оплачено рахунок ${p.number} — ${kc(p.amount_cents)}.`
    case 'invoice.unpaid': return `↩️ ${name(p)}: рахунок ${p.number} знову очікує оплату.`
    case 'invoice.cancel': return `🚫 ${name(p)}: рахунок ${p.number} скасовано.`
    case 'receipt.added': return `🧾 ${name(p)}: ${p.by ?? 'працівник'} надіслав чек${p.amount_cents ? ' на ' + kc(p.amount_cents) : ''}${p.vendor ? ' (' + p.vendor + ')' : ''}. Підтвердіть у «Звітності» → «Чеки».`
    case 'handover.signed': return `✍️ ${name(p)}: замовник ${p.by ?? ''} підписав протокол здачі №${p.number} у порталі${p.comment ? ' із зауваженням: «' + p.comment + '»' : ''}.`
    case 'billing.subscription': return p.status === 'past_due' || p.status === 'unpaid' ? `💳 Оплата тарифу ${p.plan ?? ''} не пройшла. Перевірте картку в «Тарифи → Керувати оплатою».` : p.status === 'canceled' ? `💳 Тариф ${p.plan ?? ''} скасовано.` : p.status === 'active' ? `💳 Тариф ${p.plan}: оплачено${p.period_end ? ', діє до ' + dm(String(p.period_end).slice(0, 10)) : ''}.` : null
    default: return null
  }
}

const SHARE_KEYBOARD = { keyboard: [[{ text: '📱 Поділитися номером', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }
export const CREW_TEXT = {
  invite: (i: { name: string; company: string }) => `Вітаю, ${i.name}! Це бот компанії ${i.company}.\nНатисніть «📱 Поділитися номером» — так ми переконаємося, що це саме ви.`,
  invalid: 'Запрошення недійсне або застаріло (діє 7 днів). Попросіть власника надіслати нове.',
  linked: (l: CrewLink) => `Готово, ${l.name ?? ''}! Ви підключені до ${l.company ?? 'компанії'}.\nЩовечора о 18:00 тут буде ваш об'єкт на завтра.`,
  mismatch: 'Цей номер не збігається з тим, що вказав власник. Попросіть власника перевірити ваш номер у профілі й надіслати нове запрошення.',
  foreign: 'Поділіться, будь ласка, своїм номером — кнопкою нижче, а не чужим контактом.',
}
/* One message per chat: tomorrow's object(s), Ukrainian; address and note only when known. */
export function formatEvening(rows: CrewEvening[]): Map<number, string> {
  const byChat = new Map<number, CrewEvening[]>()
  for (const r of rows) byChat.set(r.chat_id, [...(byChat.get(r.chat_id) ?? []), r])
  const out = new Map<number, string>()
  for (const [chat, list] of byChat) {
    const lines = list.map(r => `🏗 ${r.project_name}${r.project_address ? '\n📍 ' + r.project_address : ''}${r.note ? '\n📝 ' + r.note : ''}`)
    out.set(chat, `${list[0].member_name}, завтра (${dm(list[0].work_date)}):\n${lines.join('\n\n')}`)
  }
  return out
}

/* DAILY-TASKS: Рулетка's list from the app's last snapshot (src/domain/dailyTasks.ts), appended to the digest. */
export function formatTasks(t: { computed_at: string; tasks: { ua: string }[] } | null): string {
  if (!t || !t.tasks.length) return ''
  return '\n\n🧭 Справи від Рулетки:\n' + t.tasks.slice(0, 5).map((x, i) => `${i + 1}. ${x.ua}`).join('\n')
}

export function formatDigest(list: Digest[]): string {
  if (!list.length) return NOT_LINKED
  return list.map(d => {
    const out: string[] = [`☀️ ${d.company} · ${dm(d.date)}`]
    if (d.overdue.length) out.push('🔴 Прострочені рахунки:\n' + d.overdue.map(i => `• ${i.number} ${i.project} — ${kc(i.amount_cents)} (строк ${dm(i.due_on)})`).join('\n'))
    if (d.due_soon.length) out.push('🟡 Строк оплати до 3 днів:\n' + d.due_soon.map(i => `• ${i.number} ${i.project} — ${kc(i.amount_cents)} (до ${dm(i.due_on)})`).join('\n'))
    if (d.waiting_approval.length) out.push('⏳ Кошторис без відповіді понад 3 дні:\n' + d.waiting_approval.map(w => `• ${w.project} (надіслано ${dm(w.sent_at)})`).join('\n'))
    if (d.no_crew.length) out.push('⚠️ Об\'єкти в роботі без людей сьогодні:\n' + d.no_crew.map(n => '• ' + n).join('\n'))
    if (d.crew_today.length) out.push('👷 Сьогодні на об\'єктах:\n' + d.crew_today.map(c => `• ${c.project}: ${c.people}`).join('\n'))
    if (d.idle.length) out.push('💤 Без призначення: ' + d.idle.join(', '))
    if (out.length === 1) out.push('Сьогодні без сигналів. Гарного дня!')
    return out.join('\n\n')
  }).join('\n\n———\n\n')
}

export function createWebhookHandler(settings: Settings, call: TelegramCall, store?: Store, voice?: VoiceDeps, files?: FileDeps, sc?: ScDeps) {
  // Best effort only: isolates don't share memory; eviction or restart permits replay.
  const seen = new Map<number, Promise<void>>()
  const limit = 2048
  return async (request: Request): Promise<Response> => {
    if (!settings.secret || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== settings.secret) return new Response('Unauthorized', { status: 401 })
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
    let update: TelegramUpdate
    try { update = await request.json() as TelegramUpdate } catch { return new Response('Invalid JSON', { status: 400 }) }
    if (!update || !Number.isSafeInteger(update.update_id)) return new Response('Invalid update', { status: 400 })
    const id = update.update_id as number
    const existing = seen.get(id)
    if (existing) { try { await existing; return new Response('OK') } catch { return new Response('Telegram unavailable', { status: 502 }) } }
    const processing = (async () => {
      const cq = update.callback_query
      if (cq && files && typeof cq.data === 'string' && cq.data.startsWith('f:') && typeof cq.message?.chat?.id === 'number' && Number.isSafeInteger(cq.message.chat.id) && cq.message.chat.type === 'private') {
        const chatId = cq.message.chat.id
        await call('answerCallbackQuery', { callback_query_id: cq.id })
        if (typeof cq.message.message_id === 'number') await call('editMessageReplyMarkup', { chat_id: chatId, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } })
        for (const r of await handleFileCallback(files, chatId, cq.data.slice(0, 64))) await call('sendMessage', { chat_id: chatId, text: r.text, ...(r.extra ?? {}) })
        return
      }
      /* SHIFT-01: s:start / s:end / s:p:<object> — the worker's shift buttons. */
      if (cq && store?.shift && typeof cq.data === 'string' && cq.data.startsWith('s:') && typeof cq.message?.chat?.id === 'number' && Number.isSafeInteger(cq.message.chat.id) && cq.message.chat.type === 'private') {
        const chatId = cq.message.chat.id, parsed = shiftCallback(cq.data.slice(0, 64)), lang = langOf(cq.from?.language_code)
        await call('answerCallbackQuery', { callback_query_id: cq.id })
        if (!parsed) return
        if (parsed.project && typeof cq.message.message_id === 'number') await call('editMessageReplyMarkup', { chat_id: chatId, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } })
        for (const r of shiftReplies(lang, await store.shift(chatId, parsed.action, parsed.project))) await call('sendMessage', { chat_id: chatId, text: r.text, ...(r.extra ?? {}) })
        return
      }
      /* TG-SIGNUP: a platform admin approves or rejects a company request with one tap. The database checks the admin. */
      if (cq && typeof cq.data === 'string' && /^adm:[yn]:[0-9a-f-]{36}$/.test(cq.data) && store?.adminReview && typeof cq.message?.chat?.id === 'number' && Number.isSafeInteger(cq.message.chat.id)) {
        const [, yn, id] = cq.data.split(':'), chatId = cq.message.chat.id
        const r = await store.adminReview(chatId, id, yn === 'y')
        await call('answerCallbackQuery', { callback_query_id: cq.id, text: r.status === 'APPROVED' ? 'Активовано' : r.status === 'REJECTED' ? 'Відхилено' : 'Не вдалося' })
        if (r.status === 'APPROVED' || r.status === 'REJECTED') await call('editMessageText', { chat_id: chatId, message_id: cq.message.message_id, text: (r.status === 'APPROVED' ? '✅ Активовано: «' : '✖ Відхилено: «') + (r.company ?? '') + '»' })
        return
      }
      /* BOT-WELCOME buttons: w:today (owner's digest), w:owner / w:worker (a stranger tells who they are). */
      if (cq && typeof cq.data === 'string' && ['w:today', 'w:owner', 'w:worker'].includes(cq.data) && typeof cq.message?.chat?.id === 'number' && Number.isSafeInteger(cq.message.chat.id) && cq.message.chat.type === 'private') {
        const chatId = cq.message.chat.id, lang = langOf(cq.from?.language_code), app = appUrl(settings.miniAppUrl)
        await call('answerCallbackQuery', { callback_query_id: cq.id })
        if (cq.data === 'w:today') await call('sendMessage', { chat_id: chatId, text: store ? formatDigest(await store.digest(chatId)) + formatTasks(store.tasks ? await store.tasks(chatId).catch(() => null) : null) : NOT_LINKED })
        else if (cq.data === 'w:owner') await call('sendMessage', { chat_id: chatId, text: ROLE_HELP.owner[lang], ...(app ? { reply_markup: APP_BUTTON(app, lang === 'ua' ? '📱 Відкрити застосунок' : '📱 Otevřít aplikaci') } : {}) })
        else if (cq.data === 'w:worker') await call('sendMessage', { chat_id: chatId, text: ROLE_HELP.worker[lang] })
        return
      }
      /* BOT-SUBCONTRACT: c:* from the subcontractor, o:ma / o:mr / o:ia from the owner */
      if (cq && sc && typeof cq.data === 'string' && /^(c:[sixr]:|j:[wyndveaxc]|o:(ma|mr|ia|ca|cr|sa|vc|da|dr|sh|sn):)/.test(cq.data) && typeof cq.message?.chat?.id === 'number' && Number.isSafeInteger(cq.message.chat.id) && cq.message.chat.type === 'private') {
        const chatId = cq.message.chat.id
        await call('answerCallbackQuery', { callback_query_id: cq.id })
        if (typeof cq.message.message_id === 'number') await call('editMessageReplyMarkup', { chat_id: chatId, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } })
        for (const r of await handleScCallback(sc, chatId, cq.data.slice(0, 64), langOf(cq.from?.language_code)) ?? []) await call('sendMessage', { chat_id: chatId, text: r.text, ...(r.extra ?? {}) })
        return
      }
      if (cq && voice && typeof cq.data === 'string' && typeof cq.message?.chat?.id === 'number' && Number.isSafeInteger(cq.message.chat.id) && cq.message.chat.type === 'private') {
        const chatId = cq.message.chat.id
        await call('answerCallbackQuery', { callback_query_id: cq.id })
        if (typeof cq.message.message_id === 'number') await call('editMessageReplyMarkup', { chat_id: chatId, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } })
        for (const r of await handleCallback(voice, chatId, cq.data.slice(0, 64))) await call('sendMessage', { chat_id: chatId, text: r.text, ...(r.extra ?? {}) })
        return
      }
      const message = update.message
      /* FILES-02: a photo (largest size) or an image/PDF sent as a file. */
      const photo = Array.isArray(message?.photo) ? message.photo[message.photo.length - 1] : undefined
      const doc = message?.document
      const incoming = photo && typeof photo.file_id === 'string' ? { fileId: photo.file_id, mime: 'image/jpeg', size: typeof photo.file_size === 'number' ? photo.file_size : 0 }
        : doc && typeof doc.file_id === 'string' ? { fileId: doc.file_id, mime: typeof doc.mime_type === 'string' ? doc.mime_type : '', size: typeof doc.file_size === 'number' ? doc.file_size : 0 } : null
      if (message && incoming && files && typeof message.chat?.id === 'number' && Number.isSafeInteger(message.chat.id) && message.chat.type === 'private') {
        const chatId = message.chat.id
        const replies = await handleFile(files, chatId, { ...incoming, caption: typeof message.caption === 'string' ? message.caption : '' })
        for (const r of replies ?? [{ text: NOT_LINKED }]) await call('sendMessage', { chat_id: chatId, text: r.text, ...(r.extra ?? {}) })
        return
      }
      const v = message?.voice
      if (message && v && voice && typeof v.file_id === 'string' && typeof message.chat?.id === 'number' && Number.isSafeInteger(message.chat.id) && message.chat.type === 'private') {
        const chatId = message.chat.id
        const replies = await handleOwnerInput(voice, chatId, { voice: { fileId: v.file_id, duration: typeof v.duration === 'number' ? v.duration : 0 } })
        for (const r of replies ?? [{ text: NOT_LINKED }]) await call('sendMessage', { chat_id: chatId, text: r.text, ...(r.extra ?? {}) })
        return
      }
      const contact = message?.contact
      if (message && contact && typeof message.chat?.id === 'number' && Number.isSafeInteger(message.chat.id) && message.chat.type === 'private' && store?.confirmContact) {
        const chatId = message.chat.id
        const reply = (body: string, extra: Record<string, unknown> = {}) => call('sendMessage', { chat_id: chatId, text: body, ...extra })
        if (typeof contact.phone_number !== 'string' || contact.user_id !== message.from?.id) { await reply(CREW_TEXT.foreign, { reply_markup: SHARE_KEYBOARD }); return }
        const result = await store.confirmContact(chatId, contact.phone_number)
        await reply(result.status === 'linked' ? CREW_TEXT.linked(result) : result.status === 'mismatch' ? CREW_TEXT.mismatch : CREW_TEXT.invalid, { reply_markup: { remove_keyboard: true } })
        const app = appUrl(settings.miniAppUrl)
        if (result.status === 'linked' && app) {
          await call('setChatMenuButton', { chat_id: chatId, menu_button: MENU_BUTTON(app) })
          await reply('Ваш графік на 2 тижні — тут, кнопкою «📱 Застосунок»:', { reply_markup: APP_BUTTON(app, '📱 Мій графік') })
        }
        const scMe = result.status === 'linked' && sc ? await sc.me(chatId).catch(() => null) : null
        if (scMe?.subs.length) { await reply('Ви на підряді (OSVČ): тут ваші етапи, дедлайни, фактури й додаткові роботи. Змін і годин немає.', { reply_markup: scKeyboard(langOf(message.from?.language_code)) }); return }
        if (result.status === 'linked' && store.shift) await reply('На об’єкті натисніть «▶️ Почати зміну», а коли їдете — «⏹ Завершити зміну». Години самі підуть у табель.', { reply_markup: shiftKeyboard('ua') })
        return
      }
      if (!message || typeof message.text !== 'string' || typeof message.chat?.id !== 'number' || !Number.isSafeInteger(message.chat.id)) return
      const chatId = message.chat.id, privateChat = message.chat.type === 'private'
      /* BOT-PASTE: a pasted invite link («https://t.me/…?start=inv_…») or a bare «inv_…» works like tapping the link. */
      const text = startFromPaste(message.text.trim())
      let scReplies: { text: string; extra?: Record<string, unknown> }[] | null = null
      const send = (body: string, extra: Record<string, unknown> = {}) => call('sendMessage', { chat_id: chatId, text: body, ...extra })
      const start = /^\/start(?:@[A-Za-z0-9_]+)?(?:\s+(\S+))?$/.exec(text)
      if (start) {
        const code = start[1]?.match(/^link_([A-Za-z0-9]{16,64})$/)?.[1]
        const invite = start[1]?.match(/^inv_([A-Za-z0-9]{16,64})$/)?.[1]
        if (invite && privateChat && store?.claimInvite) {
          const found = await store.claimInvite(invite, chatId)
          await send(found ? CREW_TEXT.invite(found) : CREW_TEXT.invalid, found ? { reply_markup: SHARE_KEYBOARD } : {})
          return
        }
        if (code && store && privateChat) {
          const company = await store.consumeLink(code, chatId)
          await send(company ? LINKED(company) : 'Посилання недійсне або застаріло (діє 10 хвилин). Створіть нове в застосунку.', { reply_markup: KEYBOARD })
          const app = appUrl(settings.miniAppUrl)
          if (company && app) {
            await call('setChatMenuButton', { chat_id: chatId, menu_button: MENU_BUTTON(app) })
            await send('Тепер увесь застосунок — об’єкти, графік, фактури — відкривається тут, без пароля:', { reply_markup: APP_BUTTON(app) })
          }
          return
        }
        const app = appUrl(settings.miniAppUrl)
        if (!privateChat) { await send(INTRO); return }
        /* BOT-WELCOME: one message that already knows who came. */
        const who = store?.whoami ? await store.whoami(chatId) : null
        const digest = who?.role === 'owner' && store ? (await store.digest(chatId))[0] : undefined
        const first = typeof message.from?.first_name === 'string' ? message.from.first_name.slice(0, 40) : ''
        const w = welcome(langOf(message.from?.language_code), who, first, new Date(), digest)
        if (app && who) await call('setChatMenuButton', { chat_id: chatId, menu_button: MENU_BUTTON(app) })
        await send(w.text, { reply_markup: keyboard(w, app) })
      } else if (/^(\/app(?:@[A-Za-z0-9_]+)?|застосунок|додаток|aplikace)$/i.test(text) && appUrl(settings.miniAppUrl)) {
        const app = appUrl(settings.miniAppUrl)!
        if (privateChat) await call('setChatMenuButton', { chat_id: chatId, menu_button: MENU_BUTTON(app) })
        await send('Відкрийте застосунок:', { reply_markup: APP_BUTTON(app) })
      } else if (/^(\/today(?:@[A-Za-z0-9_]+)?|сьогодні)$/i.test(text)) {
        await send(store ? formatDigest(await store.digest(chatId)) : NOT_LINKED)
      } else if (/^\/stop(?:@[A-Za-z0-9_]+)?$/.test(text)) {
        const n = store ? await store.unlink(chatId) + (store.unlinkCrew ? await store.unlinkCrew(chatId) : 0) : 0
        await send(n ? 'Сповіщення відключено. Підключити знову можна в застосунку.' : NOT_LINKED, { reply_markup: { remove_keyboard: true } })
      } else if (privateChat && sc && (scReplies = await handleScText(sc, chatId, text, langOf(message.from?.language_code), !!isShiftText(text)).catch(() => null))) {
        for (const r of scReplies) await send(r.text, r.extra ?? {})
      } else if (privateChat && store?.shift && isShiftText(text)) {
        for (const r of shiftReplies(langOf(message.from?.language_code), await store.shift(chatId, isShiftText(text)!))) await send(r.text, r.extra ?? {})
      } else {
        const replies = voice && privateChat ? await handleOwnerInput(voice, chatId, { text }) : null
        if (replies) for (const r of replies) await send(r.text, r.extra ?? {})
        else {
          /* BOT-FALLBACK: the hint fits who is writing — owner commands only to an owner. */
          const who = privateChat && store?.whoami ? await store.whoami(chatId).catch(() => null) : null
          const lang = langOf(message.from?.language_code)
          if (!privateChat || who?.role === 'owner') await send(FALLBACK)
          else if (who?.role === 'worker') await send(WORKER_HINT[lang], store?.shift ? { reply_markup: shiftKeyboard(lang) } : {})
          else {
            const first = typeof message.from?.first_name === 'string' ? message.from.first_name.slice(0, 40) : ''
            const w = welcome(lang, null, first, new Date())
            await send(w.text, { reply_markup: keyboard(w, appUrl(settings.miniAppUrl)) })
          }
        }
      }
    })()
    seen.set(id, processing)
    try {
      await processing
      while (seen.size > limit) { const oldest = seen.keys().next().value; if (oldest === undefined) break; seen.delete(oldest) }
      return new Response('OK')
    } catch { seen.delete(id); return new Response('Telegram unavailable', { status: 502 }) }
  }
}

/* Called by pg_cron: mode "events" every minute, mode "digest" at 7:00 Prague. Marks an event only after every chat got it;
   a chat that blocked the bot (403) does not hold the queue. */
export function createNotifier(cronSecret: string, call: TelegramCall, store: NotifyStore, app: string | null = null, verify?: (secret: string) => Promise<boolean>) {
  return async (request: Request): Promise<Response> => {
    const given = request.headers.get('x-cron-secret') ?? ''
    const ok = (!!cronSecret && given === cronSecret) || (!!verify && given.length >= 32 && await verify(given).catch(() => false))
    if (!ok) return new Response('Unauthorized', { status: 401 })
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
    let mode = 'events'
    try { const body = await request.json() as { mode?: unknown }; if (body && (body.mode === 'digest' || body.mode === 'crew')) mode = body.mode } catch { /* default: events */ }
    let sent = 0, failed = 0
    if (mode === 'crew') {
      for (const [chat, text] of formatEvening(store.crewEvening ? await store.crewEvening() : [])) {
        try { await call('sendMessage', { chat_id: chat, text }); sent++ } catch { failed++ }
      }
      return Response.json({ mode, sent, failed })
    }
    if (mode === 'digest') {
      for (const chat of await store.linkedChats()) {
        try {
          const tasks = store.tasks ? await store.tasks(chat).catch(() => null) : null
          await call('sendMessage', { chat_id: chat, text: formatDigest(await store.digest(chat)) + formatTasks(tasks), ...(app ? { reply_markup: APP_BUTTON(app) } : {}) }); sent++
        } catch { failed++ }
      }
      return Response.json({ mode, sent, failed })
    }
    const events = await store.pending()
    const byEvent = new Map<number, PendingEvent[]>()
    for (const e of events) byEvent.set(e.event_id, [...(byEvent.get(e.event_id) ?? []), e])
    const done: number[] = []
    for (const [eventId, rows] of byEvent) {
      const text = formatEvent(rows[0].kind, rows[0].payload ?? {})
      let ok = true
      if (text) for (const r of rows) {
        try { await call('sendMessage', { chat_id: r.chat_id, text }); sent++ }
        catch (error) { if (!(error instanceof TelegramError && error.status === 403)) { ok = false; failed++ } }
      }
      if (ok) done.push(eventId)
    }
    if (done.length) await store.markNotified(done)
    /* TG-SIGNUP outbox: messages the database queued (new company request, «фірму активовано»). */
    const posted: number[] = []
    for (const m of store.outbox ? await store.outbox() : []) {
      try { await call('sendMessage', { chat_id: m.chat_id, text: m.text, ...(m.markup ? { reply_markup: m.markup } : {}) }); sent++; posted.push(m.id) }
      catch (error) { if (error instanceof TelegramError && (error.status === 403 || error.status === 400)) posted.push(m.id); else failed++ }
    }
    if (posted.length && store.markOutbox) await store.markOutbox(posted)
    return Response.json({ mode, sent, failed, marked: done.length, outbox: posted.length })
  }
}

export class TelegramError extends Error { status: number; constructor(status: number) { super('Telegram request failed'); this.status = status } }

/* BOT-FORMAT: every message reads as a card — the first line bold, a blank line after it, amounts «12 080 Kč».
   Plain text in, Telegram HTML out (escaped); if Telegram cannot parse it the plain text is sent instead. */
export function richText(text: string): string {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/(\d),(\d{3})(?=\s?Kč)/g, '$1\u00a0$2')
  const [head, ...rest] = esc.split('\n')
  if (!rest.length) return head.length > 90 ? head.replace(/^(.{20,90}?[.:!?])\s+/, '<b>$1</b>\n') : `<b>${head}</b>`
  return `<b>${head}</b>\n` + (rest[0].trim() ? '\n' : '') + rest.join('\n')
}
export function createTelegramCall(token: string, fetchImpl: typeof fetch = fetch): TelegramCall {
  const post = async (method: string, body: Record<string, unknown>) => {
    const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const result = await response.json() as { ok?: boolean }
    return { ok: response.ok && result.ok === true, status: response.status }
  }
  return async (method, body) => {
    if (!token) throw new Error('TELEGRAM_BOT_TOKEN not configured')
    const rich = method === 'sendMessage' && typeof body.text === 'string' && !body.parse_mode
    let r = await post(method, rich ? { ...body, text: richText(body.text as string), parse_mode: 'HTML' } : body)
    if (!r.ok && rich && r.status === 400) r = await post(method, body)
    if (!r.ok) throw new TelegramError(r.status)
  }
}

/* BOT-SETUP: GET …/telegram-bot/setup — self-check and self-repair, opened by the owner in a browser.
   Shows the bot name and where Telegram delivers messages (with its last error), then points the webhook at this
   very function (with the webhook secret) and sets the «📱 Застосунок» menu button for everyone.
   Reveals no token or secret, and can only point the bot at itself, so it is safe to leave public. */
export type SetupDeps = { api: (method: string, body?: Record<string, unknown>) => Promise<{ ok?: boolean; result?: Record<string, unknown>; description?: string }>; selfUrl: string; secret: string; app: string | null }
export async function runSetup(d: SetupDeps): Promise<Record<string, unknown>> {
  const me = await d.api('getMe'), before = await d.api('getWebhookInfo')
  const info = (before.result ?? {}) as { url?: string; last_error_message?: string; last_error_date?: number; pending_update_count?: number }
  const set = await d.api('setWebhook', { url: d.selfUrl, ...(d.secret ? { secret_token: d.secret } : {}), allowed_updates: ['message', 'callback_query'], drop_pending_updates: false })
  const menu = d.app ? await d.api('setChatMenuButton', { menu_button: MENU_BUTTON(d.app) }) : { ok: false, description: 'no app url' }
  const profile = [await d.api('setMyDescription', { description: PROFILE.ua.description }), await d.api('setMyDescription', { description: PROFILE.cz.description, language_code: 'cs' }),
    await d.api('setMyShortDescription', { short_description: PROFILE.ua.short }), await d.api('setMyShortDescription', { short_description: PROFILE.cz.short, language_code: 'cs' }),
    await d.api('setMyCommands', { commands: PROFILE.commands.ua }), await d.api('setMyCommands', { commands: PROFILE.commands.cz, language_code: 'cs' })]
  const after = ((await d.api('getWebhookInfo')).result ?? {}) as { url?: string; pending_update_count?: number }
  return {
    bot: me.ok ? '@' + String((me.result as { username?: string } | undefined)?.username ?? '?') : 'TOKEN NOT VALID: ' + (me.description ?? ''),
    webhook_before: info.url || '(не встановлено)', last_error: info.last_error_message ?? null,
    last_error_at: info.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null,
    webhook_now: after.url ?? null, webhook_ok: !!set.ok && after.url === d.selfUrl, webhook_secret: d.secret ? 'set' : 'MISSING (TELEGRAM_WEBHOOK_SECRET)',
    menu_button: menu.ok ? 'ok' : 'failed: ' + (menu.description ?? ''), profile: profile.every(r => r.ok) ? 'ok' : 'failed', waiting_messages: after.pending_update_count ?? 0,
  }
}
