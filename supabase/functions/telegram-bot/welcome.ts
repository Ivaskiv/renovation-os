/* BOT-WELCOME: /start knows who came — owner, worker or a stranger — and answers in one message with buttons.
   The assistant has a name (Рулетка / Metrinka) and speaks Ukrainian or Czech by the user's Telegram language. */
import type { Digest } from './core.ts'

export const ASSISTANT = { ua: 'Рулетка', cz: 'Metrinka' } as const
export type Lang = 'ua' | 'cz'
export type Who =
  | { role: 'owner'; company: string; active: number }
  | { role: 'worker'; name: string; company: string; today: string; next: { date: string; project: string; address: string | null } | null }
  | null

/* Czech/Slovak Telegram → Czech; everyone else → Ukrainian (the owners and crews are mostly Ukrainian). */
export const langOf = (code: unknown): Lang => typeof code === 'string' && /^(cs|sk)\b/i.test(code) ? 'cz' : 'ua'

/* Prague local hour → greeting. */
export function greeting(lang: Lang, now: Date): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Prague' }).format(now))
  const [m, d, e, n] = lang === 'ua' ? ['Доброго ранку', 'Добрий день', 'Добрий вечір', 'Доброї ночі'] : ['Dobré ráno', 'Dobrý den', 'Dobrý večer', 'Dobrou noc']
  return h >= 5 && h < 11 ? m : h >= 11 && h < 17 ? d : h >= 17 && h < 23 ? e : n
}

const kc = (cents: number) => Math.round(cents / 100).toLocaleString('cs-CZ').replace(/\s/g, ' ') + ' Kč'
const plural = (n: number, one: string, few: string, many: string) => { const t = n % 10, h = n % 100; return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many }

/* The day in 3 lines at most: people on site, what is burning, what waits. Nothing burning → say so. */
export function ownerSummary(lang: Lang, active: number, d: Digest | undefined): string[] {
  const ua = lang === 'ua', out: string[] = []
  out.push(ua ? `🏗 В роботі: ${active} ${plural(active, 'об’єкт', 'об’єкти', 'об’єктів')}` : `🏗 Rozpracováno: ${active} ${active === 1 ? 'stavba' : active >= 2 && active <= 4 ? 'stavby' : 'staveb'}`)
  const people = d ? d.crew_today.reduce((s, c) => s + c.people.split(',').filter(x => x.trim()).length, 0) : 0
  out.push(people ? (ua ? `👷 Сьогодні на об’єктах: ${people}` : `👷 Dnes na stavbách: ${people}`) : (ua ? '👷 Сьогодні нікого не заплановано' : '👷 Dnes nikdo naplánován'))
  const overdue = d?.overdue ?? [], waiting = d?.waiting_approval ?? []
  if (overdue.length) out.push(ua ? `🔴 Прострочено: ${overdue.length} ${plural(overdue.length, 'рахунок', 'рахунки', 'рахунків')} · ${kc(overdue.reduce((s, i) => s + i.amount_cents, 0))}` : `🔴 Po splatnosti: ${overdue.length} · ${kc(overdue.reduce((s, i) => s + i.amount_cents, 0))}`)
  if (waiting.length) out.push(ua ? `⏳ Кошторис без відповіді: ${waiting.length}` : `⏳ Rozpočet bez odpovědi: ${waiting.length}`)
  if (!overdue.length && !waiting.length && !d?.no_crew.length) out.push(ua ? '✅ Нічого не горить' : '✅ Nic nehoří')
  return out
}

const when = (lang: Lang, date: string, today: string) => {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86400000)
  if (days === 0) return lang === 'ua' ? 'сьогодні' : 'dnes'
  if (days === 1) return lang === 'ua' ? 'завтра' : 'zítra'
  return Number(date.slice(8, 10)) + '. ' + Number(date.slice(5, 7)) + '.'
}

export type Welcome = { text: string; buttons: { text: string; app?: true; data?: string }[][] }

export function welcome(lang: Lang, who: Who, first: string, now: Date, digest?: Digest): Welcome {
  const ua = lang === 'ua', me = ASSISTANT[lang], hi = first ? `, ${first}` : ''
  if (who?.role === 'owner') return {
    text: `${greeting(lang, now)}${hi} 👋\n${ua ? `Я ${me} — помічниця ${who.company}.` : `Jsem ${me}, asistentka firmy ${who.company}.`}\n\n${ownerSummary(lang, who.active, digest).join('\n')}`,
    buttons: [[{ text: ua ? '📱 Відкрити' : '📱 Otevřít', app: true }, { text: ua ? '☀️ Зведення дня' : '☀️ Přehled dne', data: 'w:today' }]],
  }
  if (who?.role === 'worker') {
    const next = who.next ? (ua ? `📍 Наступна зміна — ${when(lang, who.next.date, who.today)}: ${who.next.project}${who.next.address ? `, ${who.next.address}` : ''}` : `📍 Další směna — ${when(lang, who.next.date, who.today)}: ${who.next.project}${who.next.address ? `, ${who.next.address}` : ''}`)
      : (ua ? '📍 Найближчих змін поки немає — щойно власник поставить, я напишу.' : '📍 Zatím žádná směna — jakmile vás majitel naplánuje, napíšu.')
    return {
      text: `${ua ? 'Привіт' : 'Ahoj'}, ${who.name || first} 👷\n${ua ? `Я ${me} з ${who.company}.` : `Jsem ${me} z firmy ${who.company}.`}\n\n${next}\n${ua ? '📷 Надішли фото чи чек — збережу до об’єкта.' : '📷 Pošlete fotku nebo účtenku — uložím ji ke stavbě.'}`,
      buttons: [[{ text: ua ? '▶️ Почати зміну' : '▶️ Začít směnu', data: 's:start' }, { text: ua ? '⏹ Завершити зміну' : '⏹ Ukončit směnu', data: 's:end' }], [{ text: ua ? '📅 Мій графік' : '📅 Můj rozvrh', app: true }]],
    }
  }
  return {
    text: ua
      ? `👋 Привіт${hi}! Я ${me} — помічниця будівельної фірми.\n\n📐 Рахую кошториси й реальний прибуток\n👷 Веду графік бригади й години\n🧾 Нагадую про рахунки й оплати\n📷 Зберігаю фото й чеки з об’єктів\n\nХто ви?`
      : `👋 Ahoj${hi}! Jsem ${me}, asistentka stavební firmy.\n\n📐 Počítám rozpočty a skutečný zisk\n👷 Vedu rozvrh party a hodiny\n🧾 Hlídám faktury a platby\n📷 Ukládám fotky a účtenky ze staveb\n\nKdo jste?`,
    buttons: [[{ text: ua ? '🏗 Я власник фірми' : '🏗 Jsem majitel firmy', data: 'w:owner' }], [{ text: ua ? '👷 Я працівник' : '👷 Jsem pracovník', data: 'w:worker' }]],
  }
}

/* Answers to the stranger's buttons. */
export const ROLE_HELP = {
  owner: {
    ua: 'Чудово! Відкрийте застосунок кнопкою нижче: «Створити мою фірму» — якщо ви новенький, або «У мене вже є акаунт» — увійдете один раз, і далі я впізнаватиму вас сама. Сайт не потрібен.',
    cz: 'Skvělé! Otevřete aplikaci tlačítkem níže: «Vytvořit moji firmu», pokud jste noví, nebo «Už mám účet» — přihlásíte se jednou a pak vás poznám sama. Web není potřeba.',
  },
  worker: {
    ua: 'Попросіть власника фірми надіслати вам запрошення з розділу «Бригада» — це одне посилання. Натиснете — і я покажу ваш графік.',
    cz: 'Požádejte majitele firmy o pozvánku ze sekce «Tým» — je to jeden odkaz. Klepnete na něj a ukážu vám rozvrh.',
  },
} as const

/* Telegram inline keyboard from our buttons (web_app needs the app URL). */
export function keyboard(w: Welcome, app: string | null) {
  return { inline_keyboard: w.buttons.map(row => row.flatMap(b => b.app ? (app ? [{ text: b.text, web_app: { url: app } }] : []) : [{ text: b.text, callback_data: b.data }])).filter(r => r.length) }
}

/* Bot profile texts (shown before «Start») and the command menu, set by /setup. */
export const PROFILE = {
  ua: { description: `Я ${ASSISTANT.ua} — помічниця будівельної фірми: кошториси й прибуток, графік бригади, рахунки, фото й чеки з об’єктів. Натисніть «Start».`, short: 'Помічниця будівельної фірми: кошториси, бригада, гроші.' },
  cz: { description: `Jsem ${ASSISTANT.cz} — asistentka stavební firmy: rozpočty a zisk, rozvrh party, faktury, fotky a účtenky ze staveb. Klikněte na «Start».`, short: 'Asistentka stavební firmy: rozpočty, parta, peníze.' },
  commands: {
    ua: [{ command: 'start', description: 'Головне' }, { command: 'today', description: 'Зведення дня' }, { command: 'app', description: 'Відкрити застосунок' }, { command: 'stop', description: 'Вимкнути сповіщення' }],
    cz: [{ command: 'start', description: 'Hlavní' }, { command: 'today', description: 'Přehled dne' }, { command: 'app', description: 'Otevřít aplikaci' }, { command: 'stop', description: 'Vypnout upozornění' }],
  },
}
