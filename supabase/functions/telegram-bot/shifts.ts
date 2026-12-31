/* SHIFT-01: «▶️ Почати зміну» / «⏹ Завершити зміну» for a linked worker. All rules live in the database
   (telegram_shift): object of the day, one open shift, rounding to 15 min, daily limit, owner's hours win, locked month.
   This file only turns the answer into words and buttons. Ukrainian or Czech by the worker's Telegram language. */
import type { Lang } from './welcome.ts'

export type ShiftAnswer = {
  status: 'started' | 'already' | 'ended' | 'no_open' | 'no_projects' | 'choose' | 'not_linked' | 'invalid'
  project?: string; started?: string; ended?: string; hours?: number; result?: string
  choices?: { id: string; name: string }[]
  auto?: { date: string; project: string; hours: number; result: string } | null
}
export type ShiftCall = (chatId: number, action: 'start' | 'end', project?: string) => Promise<ShiftAnswer>
export type ShiftReply = { text: string; extra?: Record<string, unknown> }

export const SHIFT_TEXT = { ua: { start: '▶️ Почати зміну', end: '⏹ Завершити зміну' }, cz: { start: '▶️ Začít směnu', end: '⏹ Ukončit směnu' } } as const
/* Stays under the message field, so the worker taps it every day without scrolling. */
export const shiftKeyboard = (lang: Lang) => ({ keyboard: [[{ text: SHIFT_TEXT[lang].start }, { text: SHIFT_TEXT[lang].end }]], resize_keyboard: true, is_persistent: true })
/* Telegram apps differ in emoji form (with or without U+FE0F) and may add spaces: compare the plain words. */
export const isShiftText = (raw: string): 'start' | 'end' | null => {
  const t = raw.replace(/\uFE0F/g, '').replace(/\s+/g, ' ').trim()
  return /^(▶\s*)?(почати зміну|začít směnu|\/shift_start)$/i.test(t) ? 'start' : /^(⏹\s*)?(завершити зміну|ukončit směnu|\/shift_end)$/i.test(t) ? 'end' : null
}

const hm = (iso?: string) => iso ? new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }).format(new Date(iso)) : ''
const dm = (iso: string) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.'
const h = (n?: number) => (n ?? 0).toLocaleString('cs-CZ', { maximumFractionDigits: 2 }).replace(/\s/g, '\u00a0')

function saved(lang: Lang, result: string | undefined, hours: number | undefined): string {
  const ua = lang === 'ua'
  if (result === 'saved') return ua ? `✅ У табель: ${h(hours)} год.` : `✅ Do docházky: ${h(hours)} h.`
  if (result === 'owner_set') return ua ? 'ℹ️ Власник уже вписав години за цей день — табель не змінюю.' : 'ℹ️ Majitel už hodiny za tento den zapsal — docházku neměním.'
  if (result === 'locked') return ua ? '⚠️ Зарплату за цей місяць уже закрито. Напишіть власнику, щоб додав години.' : '⚠️ Mzdy za tento měsíc jsou uzavřené. Napište majiteli, ať hodiny doplní.'
  if (result === 'limit') return ua ? '⚠️ Більше годин за день не можна (ліміт працівника). Напишіть власнику, якщо це помилка.' : '⚠️ Víc hodin za den nelze (limit pracovníka). Napište majiteli, pokud je to chyba.'
  return ''
}

export function shiftReplies(lang: Lang, a: ShiftAnswer): ShiftReply[] {
  const ua = lang === 'ua', kb = { reply_markup: shiftKeyboard(lang) }, out: ShiftReply[] = []
  if (a.auto) out.push({ text: (ua ? `🕒 Зміну ${dm(a.auto.date)} на «${a.auto.project}» не завершили — закрила сама: ${h(a.auto.hours)} год. Власник побачить позначку «авто».`
    : `🕒 Směna ${dm(a.auto.date)} na „${a.auto.project}“ nebyla ukončena — uzavřela jsem ji sama: ${h(a.auto.hours)} h. Majitel uvidí značku „auto“.`) + '\n' + saved(lang, a.auto.result, a.auto.hours) })
  switch (a.status) {
    case 'started': out.push({ text: ua ? `▶️ Зміну почато о ${hm(a.started)} — «${a.project}». Гарної роботи! Наприкінці натисніть «⏹ Завершити зміну».` : `▶️ Směna začala v ${hm(a.started)} — „${a.project}“. Hezkou práci! Na konci klepněte na „⏹ Ukončit směnu“.`, extra: kb }); break
    case 'already': out.push({ text: ua ? `Зміна вже йде з ${hm(a.started)} — «${a.project}».` : `Směna už běží od ${hm(a.started)} — „${a.project}“.`, extra: kb }); break
    case 'ended': out.push({ text: (ua ? `⏹ Зміну завершено: ${hm(a.started)}–${hm(a.ended)} · «${a.project}».` : `⏹ Směna ukončena: ${hm(a.started)}–${hm(a.ended)} · „${a.project}“.`) + '\n' + saved(lang, a.result, a.hours), extra: kb }); break
    case 'no_open': if (!a.auto) out.push({ text: ua ? 'Зараз немає відкритої зміни. Натисніть «▶️ Почати зміну», коли приїдете на об’єкт.' : 'Teď neběží žádná směna. Až dorazíte na stavbu, klepněte na „▶️ Začít směnu“.', extra: kb }); break
    case 'no_projects': out.push({ text: ua ? 'Вас не поставили на жоден об’єкт найближчого тижня. Попросіть власника додати вас у графік.' : 'Na příští týden nejste na žádné stavbě. Požádejte majitele, ať vás zapíše do rozvrhu.' }); break
    case 'choose': out.push({ text: ua ? 'На якому ви об’єкті?' : 'Na které jste stavbě?', extra: { reply_markup: { inline_keyboard: (a.choices ?? []).slice(0, 8).map(c => [{ text: c.name.slice(0, 60), callback_data: 's:p:' + c.id }]) } } }); break
    case 'not_linked': out.push({ text: ua ? 'Цей Telegram ще не підключено до бригади. Попросіть у власника запрошення.' : 'Tento Telegram ještě není připojen k partě. Požádejte majitele o pozvánku.' }); break
    default: out.push({ text: ua ? 'Не вдалося. Спробуйте ще раз.' : 'Nepodařilo se. Zkuste to znovu.' })
  }
  return out
}

/* s:start · s:end · s:p:<project uuid> */
export function shiftCallback(data: string): { action: 'start' | 'end'; project?: string } | null {
  if (data === 's:start') return { action: 'start' }
  if (data === 's:end') return { action: 'end' }
  const m = /^s:p:([0-9a-f-]{36})$/.exec(data)
  return m ? { action: 'start', project: m[1] } : null
}
