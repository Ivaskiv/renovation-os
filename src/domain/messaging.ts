/* Messages to people (P6a): one text for every channel; the channel only delivers it.
   Telegram: the bot sends by itself. WhatsApp (no Meta account yet): the owner sends with one tap via wa.me. */

export type Channel = 'telegram' | 'whatsapp'

/* International digits for wa.me: Czech numbers without a prefix get 420; 00 prefix becomes international. */
export function phoneDigits(phone: string | null | undefined): string | null {
  const raw = (phone ?? '').trim()
  if (!raw) return null
  let digits = raw.replace(/\D/g, '')
  if (raw.startsWith('00')) digits = digits.slice(2)
  else if (!raw.startsWith('+') && digits.length === 9) digits = '420' + digits
  return digits.length >= 11 && digits.length <= 15 ? digits : null
}

export function whatsappUrl(phone: string | null | undefined, text: string): string | null {
  const digits = phoneDigits(phone)
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null
}

export function telegramInviteUrl(bot: string, code: string): string | null {
  return /^[A-Za-z0-9_]{5,32}$/.test(bot) && /^[A-Za-z0-9]{16,64}$/.test(code) ? `https://t.me/${bot}?start=inv_${code}` : null
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name
const dayMonth = (iso: string) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.'

export type DayPlan = { date: string; projectName: string; address?: string | null; note?: string | null }

/* The same wording the bot sends at 18:00, so WhatsApp and Telegram people get one message. */
export function dayPlanMessage(name: string, plan: DayPlan | null, ua: boolean, tomorrow: string): string {
  const who = firstName(name)
  if (!plan) return ua ? `${who}, на ${dayMonth(tomorrow)} вас поки не призначено. Я напишу, коли буде об'єкт.` : `${who}, na ${dayMonth(tomorrow)} zatím nejste naplánován(a). Ozvu se, až bude stavba.`
  const head = ua ? `${who}, ${plan.date === tomorrow ? 'завтра' : dayMonth(plan.date)} (${dayMonth(plan.date)}):` : `${who}, ${plan.date === tomorrow ? 'zítra' : dayMonth(plan.date)} (${dayMonth(plan.date)}):`
  return [head, '🏗 ' + plan.projectName, plan.address ? '📍 ' + plan.address : '', plan.note ? '📝 ' + plan.note : ''].filter(Boolean).join('\n')
}

export function inviteMessage(name: string, company: string, link: string, ua: boolean): string {
  const who = firstName(name)
  return ua
    ? `${who}, це ${company}. Підключіться до нашого Telegram-бота — щовечора о 18:00 там буде ваш об'єкт на завтра.\nВідкрийте посилання й натисніть «Поділитися номером»:\n${link}`
    : `${who}, tady ${company}. Připojte se k našemu Telegram botovi — každý večer v 18:00 tam bude vaše stavba na zítřek.\nOtevřete odkaz a klepněte na „Sdílet číslo“:\n${link}`
}

export function tomorrowIso(today: string): string {
  const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
