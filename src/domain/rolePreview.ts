/* ROLES-01: the owner (and the developer) checks every role from one account.
   Worker and customer: a look-only preview of their page (no link, no phone digits; nothing can be changed there).
   Guest: the login page in a private window. The evening Telegram message is built exactly like the bot builds it. */
export type PreviewRole = 'worker' | 'customer'
export type PreviewTarget = { id: string; name: string; demo: boolean }

const dm = (iso: string) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.'
export function tomorrowOf(today: string): string {
  const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10)
}
/* Same text as formatEvening() in supabase/functions/telegram-bot/core.ts (a test keeps them equal). */
export function eveningMessage(name: string, date: string, sites: readonly { project: string; address: string | null; note?: string | null }[]): string | null {
  if (!sites.length) return null
  const lines = sites.map(r => `🏗 ${r.project}${r.address ? '\n📍 ' + r.address : ''}${r.note ? '\n📝 ' + r.note : ''}`)
  return `${name}, завтра (${dm(date)}):\n${lines.join('\n\n')}`
}
/* In DEMO the owner looks at DEMO people and objects only; in real work — at real ones. */
export function previewTargets<T extends { demo: boolean }>(all: readonly T[], demoMode: boolean): T[] {
  return all.filter(t => t.demo === demoMode)
}
