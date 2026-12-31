/* BOT-WORKER-NEXT: right after «✅ Додано» the owner continues here — put the new worker on an object and send him the
   invite. Telegram does not let a bot write first, so the worker gets one link; after he opens it the bot sends his days
   itself. Ids travel in callback_data (≤ 64 bytes) as 22-char base64url UUIDs. */
export type NextDeps = {
  objects: (chatId: number) => Promise<{ status: string; objects?: { id: string; name: string }[] }>
  assign: (chatId: number, member: string, project: string, span: Span) => Promise<{ status: string; member?: string; project?: string; added?: string[]; busy?: number; linked?: boolean }>
  invite: (chatId: number, member: string) => Promise<{ status: string; name?: string; code?: string }>
  botLink: (start: string) => Promise<string | null>
  /* SHIFT-02: the owner ends a worker's shift */
  openShifts?: (chatId: number) => Promise<{ status: string; shifts?: { member: string; name: string; project: string; started: string }[] }>
  endShift?: (chatId: number, member: string, end: string) => Promise<{ status: string; name?: string; hours?: number; result?: string }>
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

/* «Заверши зміну Роману о 13:00» / «закрий зміну» → { who, end: 'now' | 'HH:MM' } */
export function parseEndShift(text: string): { who: string; end: string } | null {
  const m = /^(?:заверши|завершити|закрий|закрити|зупини)\s+змін[уиа](?:\s+(?!(?:о|в|на)\s+\d)(.*?))?(?:\s+(?:о|в|на)\s+(\d{1,2})(?:[:.](\d{2}))?)?[.!]?$/i.exec(text.trim())
  if (!m) return null
  const h = m[2] ? Number(m[2]) : null, min = m[3] ? Number(m[3]) : 0
  if (h !== null && (h > 23 || min > 59)) return null
  return { who: (m[1] ?? '').trim(), end: h === null ? 'now' : `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` }
}
const stem = (w: string) => w.toLocaleLowerCase('uk').replace(/[^\p{L}]/gu, '').slice(0, 4)
export function matchShifts<T extends { name: string }>(who: string, shifts: T[]): T[] {
  const words = who.split(/\s+/).map(stem).filter(w => w.length >= 3)
  if (!words.length) return shifts
  return shifts.filter(s => s.name.split(/\s+/).map(stem).some(n => words.includes(n)))
}
const hmLocal = (iso: string) => new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }).format(new Date(iso))
export async function askEndShift(deps: NextDeps, chatId: number, cmd: { who: string; end: string }): Promise<Reply[]> {
  if (!deps.openShifts) return [{ text: 'Не вдалося. Завершіть зміну в застосунку: «Бригада».' }]
  const r = await deps.openShifts(chatId)
  if (r.status !== 'ok') return [{ text: 'Цей чат не підключено як чат власника.' }]
  const found = matchShifts(cmd.who, r.shifts ?? [])
  if (!r.shifts?.length) return [{ text: 'Зараз ніхто не на зміні.' }]
  if (!found.length) return [{ text: `Не знайшла «${cmd.who}» серед тих, хто на зміні: ${r.shifts.map(x => x.name).join(', ')}.` }]
  const at = cmd.end === 'now' ? 'зараз' : 'о ' + cmd.end, code = cmd.end === 'now' ? 'now' : cmd.end.replace(':', '')
  return [{ text: `⏹ Завершити зміну ${at}?\n` + found.map(x => `${x.name} · «${x.project}» · почав ${hmLocal(x.started)}`).join('\n'),
    extra: { reply_markup: { inline_keyboard: [...found.slice(0, 6).map(x => [{ text: found.length > 1 ? `✅ ${x.name}`.slice(0, 60) : '✅ Так, завершити', callback_data: `w:e:${packId(x.member)}:${code}` }]),
      [{ text: '✖ Скасувати', callback_data: 'w:e:x' }]] } } }]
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
  if (kind === 'e') {
    if (a === 'x') return [{ text: 'Скасовано.' }]
    const member = unpackId(a ?? ''), end = b === 'now' ? 'now' : /^\d{4}$/.test(b ?? '') ? `${b!.slice(0, 2)}:${b!.slice(2)}` : null
    if (!member || !end || !deps.endShift) return [{ text: 'Кнопка застаріла.' }]
    const r = await deps.endShift(chatId, member, end)
    if (r.status === 'no_open') return [{ text: 'Зміна вже завершена.' }]
    if (r.status === 'bad_time') return [{ text: 'Цей час не підходить: раніше за початок зміни або ще не настав.' }]
    if (r.status !== 'ended') return [{ text: 'Не вдалося завершити зміну.' }]
    const note = r.result === 'owner_set' ? ' Години за цей день ви вже вписали самі — табель не змінено.' : r.result === 'locked' ? ' Місяць закрито — години не записано.' : ''
    return [{ text: `✅ Зміну ${r.name} завершено: ${String(r.hours ?? 0).replace('.', ',')} год у табель. Йому надіслано.${note}` }]
  }
  return null
}
