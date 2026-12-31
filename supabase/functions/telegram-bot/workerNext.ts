/* BOT-WORKER-NEXT: right after «✅ Додано» the owner continues here — put the new worker on an object and send him the
   invite. Telegram does not let a bot write first, so the worker gets one link; after he opens it the bot sends his days
   itself. Ids travel in callback_data (≤ 64 bytes) as 22-char base64url UUIDs. */
export type NextDeps = {
  objects: (chatId: number) => Promise<{ status: string; objects?: { id: string; name: string }[] }>
  assign: (chatId: number, member: string, project: string, span: Span) => Promise<{ status: string; member?: string; project?: string; added?: string[]; busy?: number; linked?: boolean }>
  invite: (chatId: number, member: string) => Promise<{ status: string; name?: string; code?: string }>
  botLink: (start: string) => Promise<string | null>
}
export type Span = 'today' | 'tomorrow' | 'week' | 'two'
type Reply = { text: string; extra?: Record<string, unknown> }
const SPANS: Record<string, Span> = { d: 'today', t: 'tomorrow', w: 'week', '2': 'two' }

export function packId(uuid: string): string {
  const hex = uuid.replace(/-/g, '')
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error('bad uuid')
  const bytes = hex.match(/../g)!.map(h => parseInt(h, 16))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function unpackId(s: string): string | null {
  if (!/^[A-Za-z0-9_-]{22}$/.test(s)) return null
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==')
  const hex = [...bin].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
const day = (iso: string) => iso.slice(8, 10) + '.' + iso.slice(5, 7)

export function nextKeyboard(memberId: string, app: string | null) {
  const m = packId(memberId)
  return { inline_keyboard: [
    [{ text: '📅 Поставити в графік', callback_data: 'w:p:' + m }],
    [{ text: '📨 Запросити в Telegram', callback_data: 'w:i:' + m }],
    ...(app ? [[{ text: '📱 Відкрити в застосунку', web_app: { url: app } }]] : []),
  ] }
}

export async function handleNext(deps: NextDeps, chatId: number, data: string): Promise<Reply[] | null> {
  const [, kind, a, b, c] = data.split(':')
  if (kind === 'p') {
    const member = unpackId(a ?? '')
    if (!member) return [{ text: 'Кнопка застаріла. Відкрийте графік у застосунку.' }]
    const r = await deps.objects(chatId)
    if (r.status !== 'ok') return [{ text: 'Цей чат не підключено як чат власника.' }]
    if (!r.objects?.length) return [{ text: 'Немає погоджених об’єктів. Поставити в графік можна лише на погоджений об’єкт — погодьте кошторис у застосунку.' }]
    return [{ text: 'На який об’єкт?', extra: { reply_markup: { inline_keyboard: r.objects.map(o => [{ text: o.name.slice(0, 40), callback_data: `w:o:${a}:${packId(o.id)}` }]) } } }]
  }
  if (kind === 'o') {
    if (!unpackId(a ?? '') || !unpackId(b ?? '')) return [{ text: 'Кнопка застаріла.' }]
    const base = `w:a:${a}:${b}:`
    return [{ text: 'На які дні?', extra: { reply_markup: { inline_keyboard: [
      [{ text: 'Сьогодні', callback_data: base + 'd' }, { text: 'Завтра', callback_data: base + 't' }],
      [{ text: '5 робочих днів', callback_data: base + 'w' }, { text: '2 тижні (10 днів)', callback_data: base + '2' }]] } } }]
  }
  if (kind === 'a') {
    const member = unpackId(a ?? ''), project = unpackId(b ?? ''), span = SPANS[c ?? '']
    if (!member || !project || !span) return [{ text: 'Кнопка застаріла.' }]
    const r = await deps.assign(chatId, member, project, span)
    if (r.status === 'not_approved') return [{ text: 'Цей об’єкт ще не погоджено — на нього не можна ставити людей.' }]
    if (r.status !== 'ok') return [{ text: 'Не вдалося поставити в графік. Спробуйте в застосунку: «Бригада → Графік».' }]
    const added = r.added ?? []
    const lines = [added.length ? `✅ ${r.member} — «${r.project}»: ${added.map(day).join(', ')}.` : `${r.member} уже має роботу на ці дні — нічого не змінено.`]
    if (r.busy) lines.push(`${r.busy} дн. пропущено: там у нього вже є об’єкт.`)
    lines.push(r.linked ? 'Йому вже надіслано в Telegram.' : 'Він ще не в боті — надішліть йому запрошення, і графік прийде сам.')
    return [{ text: lines.join('\n'), ...(r.linked ? {} : { extra: { reply_markup: { inline_keyboard: [[{ text: '📨 Запросити в Telegram', callback_data: 'w:i:' + a }]] } } }) }]
  }
  if (kind === 'i') {
    const member = unpackId(a ?? '')
    if (!member) return [{ text: 'Кнопка застаріла.' }]
    const r = await deps.invite(chatId, member)
    if (r.status === 'linked') return [{ text: `${r.name} уже підключений до бота.` }]
    if (r.status === 'no_phone') return [{ text: `У ${r.name} немає телефону. Допишіть його в застосунку — бот звіряє працівника за номером.` }]
    if (r.status !== 'ok' || !r.code) return [{ text: 'Не вдалося створити запрошення.' }]
    const link = await deps.botLink('inv_' + r.code)
    if (!link) return [{ text: 'Бот не налаштований: не знаю його імені.' }]
    const msg = `Привіт! Це бот нашої фірми: тут твій графік і кнопки «Почати / Завершити зміну». Відкрий посилання й натисни «Поділитися номером»:\n${link}`
    return [
      { text: `Запрошення для ${r.name} (діє 7 днів). Перешліть йому повідомлення нижче — у Telegram, WhatsApp чи SMS. Бот не може написати першим, це правило Telegram.`,
        extra: { reply_markup: { inline_keyboard: [[{ text: '↗️ Переслати в Telegram', url: 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('Привіт! Це бот нашої фірми: графік і зміни. Відкрий і натисни «Поділитися номером».') }]] } } },
      { text: msg, extra: { link_preview_options: { is_disabled: true } } },
    ]
  }
  return null
}
