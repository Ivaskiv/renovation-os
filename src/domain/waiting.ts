/* WAIT-01 rules (pure, no imports so Node tests load it directly). */
import type { DailyTask } from './dailyTasks'
const kc = (n: number) => Math.round(n).toLocaleString('cs-CZ').replace(/\s/g, ' ') + ' Kč'
/* WAIT-01: what is waiting for someone — extra work not yet sent or not yet approved by the customer, subcontractor
   invoices to check. The assistant shows it so nothing falls into the gap between people. */
export type Waiting = { kind: 'addendum_draft' | 'addendum_sent' | 'sc_invoice'; project: string; projectId: string; code: string; cents: number; since: string }
export function waitingTasks(w: readonly Waiting[], today: string): DailyTask[] {
  const days = (iso: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(iso.slice(0, 10))) / 86400000))
  return w.map(x => {
    const d = days(x.since), ago = d ? ` · ${d} дн.` : '', agoCz = d ? ` · ${d} dní` : ''
    if (x.kind === 'addendum_draft') return { key: `wait:d:${x.projectId}:${x.code}`, rank: 2, ua: `${x.project}: ${x.code} на ${kc(x.cents)} чекає вашого «надіслати замовнику»${ago}`, cz: `${x.project}: ${x.code} za ${kc(x.cents)} čeká na odeslání zákazníkovi${agoCz}`, go: { project: x.projectId } }
    if (x.kind === 'addendum_sent') return { key: `wait:s:${x.projectId}:${x.code}`, rank: d >= 2 ? 2 : 5, ua: `${x.project}: замовник ще не погодив ${x.code} на ${kc(x.cents)}${ago}${d >= 2 ? ' — нагадайте' : ''}`, cz: `${x.project}: zákazník zatím neschválil ${x.code} za ${kc(x.cents)}${agoCz}${d >= 2 ? ' — připomeňte' : ''}`, go: { project: x.projectId } }
    return { key: `wait:i:${x.projectId}:${x.code}`, rank: 3, ua: `${x.project}: фактура підрядника № ${x.code} на ${kc(x.cents)} чекає перевірки`, cz: `${x.project}: faktura subdodavatele č. ${x.code} za ${kc(x.cents)} čeká na kontrolu`, go: { section: 'invoices' } }
  })
}

