/* DAILY-TASKS: Рулетка's «справи на сьогодні» — the 3–5 most useful things to do now, from the same facts the screens use:
   attention items (portfolio.ts), crew & payroll (assistantFacts.crewFacts), month report (reports.ts).
   A task disappears by itself when the data changes; «завтра» hides it until the next day. One list for the site and
   the 7:00 Telegram digest (the site stores a snapshot, the bot repeats it). */
import { attentionText, type Attention } from './portfolio'
import type { crewFacts } from './assistantFacts'
import { waitingTasks, type Waiting } from './waiting'
export type { Waiting } from './waiting'

export type TaskGo = { project: string } | { section: 'shifts' | 'finance' | 'invoices' | 'reports' }
export type DailyTask = { key: string; rank: number; ua: string; cz: string; go: TaskGo }
type Crew = ReturnType<typeof crewFacts>
export const TASK_LIMIT = 5

const MONTHS_UA = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень']
const MONTHS_CZ = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec']
const kc = (n: number) => Math.round(n).toLocaleString('cs-CZ').replace(/\s/g, ' ') + ' Kč'
const RANK: Record<Attention['kind'], number> = { overdue: 1, rejected: 3, start: 3, waiting: 6, noPrice: 8 }

export function dailyTasks(a: { today: string; attention: readonly Attention[]; crew: Crew | null; unbilled: readonly string[]; noRate: readonly string[]; waiting?: readonly Waiting[] }): DailyTask[] {
  const out: DailyTask[] = [...waitingTasks(a.waiting ?? [], a.today)]
  for (const x of a.attention) out.push({ key: `att:${x.kind}:${x.projectId}`, rank: RANK[x.kind], ua: `${x.projectName}: ${attentionText(x, true)}`, cz: `${x.projectName}: ${attentionText(x, false)}`, go: { project: x.projectId } })
  if (a.crew) {
    const thisMonth = a.today.slice(0, 7) + '-01'
    for (const [k, m] of Object.entries(a.crew.payroll)) {
      const month = k.slice(6), idx = Number(month.slice(5, 7)) - 1
      if (month < thisMonth && m.status !== 'paid' && m.owedTotal > 0)
        out.push({ key: `pay:${month}`, rank: 2, ua: `Закрийте зарплати за ${MONTHS_UA[idx]}: ще ${kc(m.owedTotal)}`, cz: `Uzavřete výplaty za ${MONTHS_CZ[idx]}: zbývá ${kc(m.owedTotal)}`, go: { section: 'finance' } })
      for (const w of m.workers) if (w.form === 'form not chosen' && w.hours > 0)
        out.push({ key: `form:${w.name}`, rank: 5, ua: `${w.name}: виберіть форму роботи — без неї не порахувати зарплату`, cz: `${w.name}: vyberte formu spolupráce — bez ní nelze spočítat výplatu`, go: { section: 'finance' } })
    }
    for (const p of a.crew.activeObjectsWithoutCrewNext7days)
      out.push({ key: `crew:${p}`, rank: 4, ua: `${p}: цього тижня ніхто не запланований`, cz: `${p}: tento týden nikdo naplánován`, go: { section: 'shifts' } })
  }
  for (const p of a.unbilled) out.push({ key: `bill:${a.today.slice(0, 7)}:${p}`, rank: 7, ua: `${p}: роботи цього місяця без фактури — виставте`, cz: `${p}: práce tento měsíc bez faktury — vyfakturujte`, go: { section: 'invoices' } })
  for (const p of a.noRate) out.push({ key: `rate:${p}`, rank: 7, ua: `${p}: є години без ставки — прибуток завищений`, cz: `${p}: hodiny bez sazby — zisk je nadsazený`, go: { section: 'shifts' } })
  const seen = new Set<string>()
  return out.filter(t => !seen.has(t.key) && seen.add(t.key)).sort((x, y) => x.rank - y.rank || x.ua.localeCompare(y.ua, 'uk'))
}

/* What the owner sees now: without tasks snoozed until a later day, at most TASK_LIMIT. */
export const visibleTasks = (all: readonly DailyTask[], snoozed: Record<string, string>, today: string) =>
  all.filter(t => !(snoozed[t.key] && snoozed[t.key] > today)).slice(0, TASK_LIMIT)

export const tomorrow = (today: string) => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }

/* Snoozes older than today are dropped, so the stored object never grows. */
export const pruneSnoozes = (s: Record<string, string>, today: string) => Object.fromEntries(Object.entries(s).filter(([, d]) => d > today).slice(0, 50))

/* Snapshot for the Telegram digest: only what the bot needs to print. */
export const taskSnapshot = (all: readonly DailyTask[]) => all.slice(0, 8).map(t => ({ key: t.key, ua: t.ua.slice(0, 200), cz: t.cz.slice(0, 200) }))
