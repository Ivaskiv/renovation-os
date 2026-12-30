/* ROLES-02: the worker's Telegram chat, shown to the owner in «Подивитися очима…».
   Texts and buttons are copied from the bot (supabase/functions/telegram-bot: welcome.ts, core.ts formatEvening, files.ts);
   tests/roles02.test.mjs keeps them equal, so the preview never shows something the bot does not do. Ukrainian, as the bot. */
import { eveningMessage, tomorrowOf } from './rolePreview'

export type BotMsg = { from: 'bot' | 'me'; text: string; buttons?: string[][]; at?: string; photo?: boolean; silent?: boolean }
export type WorkerDay = { date: string; project: string; address: string | null; note?: string | null }

const when = (date: string, today: string) => {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86400000)
  return days === 0 ? 'сьогодні' : days === 1 ? 'завтра' : Number(date.slice(8, 10)) + '. ' + Number(date.slice(5, 7)) + '.'
}
/* = welcome('ua', { role: 'worker', … }).text */
export function workerWelcome(name: string, company: string, today: string, next: WorkerDay | null): string {
  const line = next ? `📍 Наступна зміна — ${when(next.date, today)}: ${next.project}${next.address ? `, ${next.address}` : ''}`
    : '📍 Найближчих змін поки немає — щойно власник поставить, я напишу.'
  return `Привіт, ${name} 👷\nЯ Рулетка з ${company}.\n\n${line}\n📷 Надішли фото чи чек — збережу до об’єкта.`
}
export const WORKER_BUTTONS = [['▶️ Почати зміну', '⏹ Завершити зміну'], ['📅 Мій графік']]
/* = shiftReplies('ua', …) in telegram-bot/shifts.ts for a shift 7:00–15:30 (8,5 h saved). */
export const shiftStarted = (project: string) => `▶️ Зміну почато о 07:00 — «${project}». Гарної роботи! Наприкінці натисніть «⏹ Завершити зміну».`
export const shiftEnded = (project: string) => `⏹ Зміну завершено: 07:00–15:30 · «${project}».\n✅ У табель: 8,5 год.`
export const KIND_BUTTONS = [['🧾 Чек', '📷 Фото з об\'єкта'], ['✖️ Скасувати']]
export const NO_PROJECTS_WORKER = 'Ви не призначені на жоден об\'єкт цього тижня. Попросіть власника поставити вас у графік.'

export function workerChat(name: string, company: string, today: string, days: readonly WorkerDay[]): BotMsg[] {
  const next = days.find(d => d.date >= today) ?? null
  const out: BotMsg[] = [{ from: 'me', text: '/start' }, { from: 'bot', text: workerWelcome(name, company, today, next), buttons: WORKER_BUTTONS }]
  const day = tomorrowOf(today)
  const evening = eveningMessage(name, day, days.filter(d => d.date === day))
  out.push(evening ? { from: 'bot', at: '18:00', text: evening } : { from: 'bot', at: '18:00', text: '', silent: true })
  const here = days.find(d => d.date === today) ?? next
  if (here) out.push({ from: 'me', at: '07:00', text: '▶️ Почати зміну' }, { from: 'bot', text: shiftStarted(here.project) })
  out.push({ from: 'me', text: '', photo: true }, { from: 'bot', text: 'Що це?', buttons: KIND_BUTTONS }, { from: 'me', text: '📷 Фото з об\'єкта' })
  let end = today; for (let i = 0; i < 6; i++) end = tomorrowOf(end)
  const week = [...new Set(days.filter(d => d.date >= today && d.date <= end).map(d => d.project))]
  if (!week.length) out.push({ from: 'bot', text: NO_PROJECTS_WORKER })
  else if (week.length === 1) out.push({ from: 'bot', text: `📷 Фото збережено: «${week[0]}».` })
  else out.push({ from: 'bot', text: 'Фото з якого об\'єкта?', buttons: [...week.slice(0, 8).map(p => [p]), ['✖️ Скасувати']] }, { from: 'me', text: week[0] }, { from: 'bot', text: `📷 Фото збережено: «${week[0]}».` })
  if (here) out.push({ from: 'me', at: '15:30', text: '⏹ Завершити зміну' }, { from: 'bot', text: shiftEnded(here.project) })
  return out
}
