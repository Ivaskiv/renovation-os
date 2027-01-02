/* Portal (customer / worker page opened from a link) — pure helpers shared by the page and the owner's link card. */
export type PortalWork = { description?: unknown; quantity?: unknown; unit?: unknown; rate?: unknown; category?: unknown }
export type PortalInvoice = { number: string; title: string; amount_cents: number; issued_on: string; due_on: string; paid_on: string | null; status: string; variable_symbol: string; period_month?: string | null }
export type PortalAddendum = { id: string; code: string; title: string; cents: number; status: 'sent' | 'approved' | 'rejected'; reason: string | null; at: string }
export type CustomerView = {
  status: 'ok'; kind: 'customer'; company: string
  project: { name: string; address: string | null; estimate_status: string; estimate_version: number; sent_at: string | null; approved_at: string | null; work_status: string; started_at: string | null; finished_at: string | null; price_cents: number | null }
  tax_mode: string | null; works: PortalWork[]; invoices: PortalInvoice[]
  addenda?: PortalAddendum[]
  pay_to: { legal_name: string | null; ico: string | null; bank_account: string | null; iban: string | null } | null
  handovers?: PortalHandover[]
  /* LANG-01 / MSG-01 */
  client_lang?: 'ua' | 'cz'
  messages?: PortalMessage[]
}
export type PortalMessage = { dir: 'out' | 'in'; text: string; at: string }
export type PortalHandover = {
  id: string; number: number; kind: 'partial' | 'final'; status: 'draft' | 'signed'; handed_on: string; note: string
  works: { name: string; qty: string; unit: string }[]; defects: { text: string; due_on: string | null; fixed_on: string | null }[]
  signed_on: string | null; signed_by: string | null; signed_via: 'paper' | 'portal' | null
}
export type WorkerMilestone = { id?: string; title: string; project: string; address: string | null; due: string | null; price_cents: number; status: 'planned' | 'submitted' | 'accepted' | 'rejected'; billed?: boolean; proposed_due?: string | null; proposed_reason?: string | null }
export type WorkerSub = { id?: string; title: string; project: string; address: string | null; status: string; price_cents: number; paid_cents: number; invoiced_cents: number }
export type WorkerRequest = { kind: 'change' | 'extra'; text: string; what: string; status: string; at: string }
export type WorkerView = { status: 'ok'; kind: 'worker'; company: string; name: string; days: { date: string; project: string; address: string | null; note: string | null }[]; milestones?: WorkerMilestone[]; subs?: WorkerSub[]; requests?: WorkerRequest[]
  profile?: { ico: string | null; address: string | null; bank: string | null }
  invoices?: { id: string; number: string; amount_cents: number; status: string; signed_at: string | null; hash: string | null; doc: import('./scInvoice').ScInvoiceDoc }[] }
/* SUB-CABINET: the milestone the subcontractor works on now — the first one not yet accepted, by deadline */
export const currentMilestone = (ms: WorkerMilestone[]) => ms.filter(m => m.status !== 'accepted').sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))[0]
export function subMoney(subs: WorkerSub[]) {
  const price = subs.reduce((a, x) => a + x.price_cents, 0), paid = subs.reduce((a, x) => a + x.paid_cents, 0), invoiced = subs.reduce((a, x) => a + x.invoiced_cents, 0)
  return { price, paid, invoiced, left: Math.max(0, price - paid - invoiced) }
}
export type PortalView = CustomerView | WorkerView | { status: 'expired' }

export const PORTAL_HASH = '#portal='
export function tokenFromHash(hash: string): string | null {
  if (!hash.startsWith(PORTAL_HASH)) return null
  const token = hash.slice(PORTAL_HASH.length).trim().toLowerCase()
  return /^[0-9a-f]{48}$/.test(token) ? token : null
}
export const portalUrl = (origin: string, pathname: string, token: string) => origin + pathname + PORTAL_HASH + token
export const sessionKey = (token: string) => 'ros-portal:' + token

/* Amount like the owner's sheet: empty quantity = the price is for the whole work. */
const n = (v: unknown) => { const x = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0 }
export function workTotal(w: PortalWork): number {
  const q = String(w.quantity ?? '').trim()
  return q === '' ? n(w.rate) : n(w.rate) * n(q)
}
export function groupWorks(works: readonly PortalWork[]): { category: string; rows: PortalWork[]; total: number }[] {
  const out: { category: string; rows: PortalWork[]; total: number }[] = []
  for (const w of works) {
    if (!String(w.description ?? '').trim() && !workTotal(w)) continue
    const category = String(w.category ?? '').trim()
    const g = out.find(x => x.category === category) ?? (out.push({ category, rows: [], total: 0 }), out[out.length - 1])
    g.rows.push(w); g.total += workTotal(w)
  }
  return out
}

export type InvoiceState = 'paid' | 'overdue' | 'open'
export const invoiceState = (i: PortalInvoice, today: string): InvoiceState => i.status === 'paid' ? 'paid' : i.due_on < today ? 'overdue' : 'open'

/* Where the job is, for the customer: 1 estimate sent → 2 approved → 3 works running → 4 done. */
export function customerStep(p: CustomerView['project']): 0 | 1 | 2 | 3 | 4 {
  if (p.work_status === 'finished') return 4
  if (p.work_status === 'in_progress') return 3
  if (p.estimate_status === 'approved') return 2
  if (p.estimate_status === 'sent') return 1
  return 0
}

/* Digits of a phone for wa.me / sms: links (Czech numbers without a prefix get +420). */
export function phoneDigits(phone: string | null | undefined): string | null {
  const first = String(phone ?? '').split(',')[0]
  let d = first.replace(/[^\d+]/g, '')
  if (d.startsWith('00')) d = '+' + d.slice(2)
  if (!d.startsWith('+') && d.replace(/\D/g, '').length === 9) d = '+420' + d
  const digits = d.replace(/\D/g, '')
  return digits.length >= 9 ? digits : null
}

/* Message the owner sends with the link: Czech for the customer, Ukrainian for the worker. */
export function shareText(kind: 'customer' | 'worker', name: string, url: string) {
  return kind === 'customer'
    ? `Dobrý den, posíláme přehled vaší zakázky „${name}“: rozpočet, faktury a platby na jednom místě. Pro vstup zadejte poslední 4 číslice svého telefonu.\n${url}`
    : `Привіт! Тут твій графік робіт на 2 тижні: ${url}\nДля входу введи останні 4 цифри свого телефону.`
}

/* WORKER-14: the worker sees all 14 days, not only the planned ones: free weekdays and weekends are shown too,
   so «графік на 14 днів» is really 14 days. Several sites on one day stay one row with all of them. */
export type FortnightDay = { date: string; weekend: boolean; work: WorkerView['days']; due?: WorkerMilestone[]; stage?: WorkerMilestone }
/* Milestone titles are stored in Czech (contract language); the Ukrainian screen shows them in Ukrainian.
   Same map as the bot (supabase/functions/telegram-bot/subcontractBot.ts UA_TITLE) — a test keeps them equal. */
export const MS_UA: Record<string, string> = {
  'Demontáž staré elektroinstalace, drážky a krabice': 'Демонтаж старої проводки, штроби й коробки',
  'Nové rozvody (kabely) ve všech místnostech': 'Нові кабелі в усіх кімнатах',
  'Nový rozvaděč, jističe a proudové chrániče': 'Новий щиток, автомати й ПЗВ',
  'Kompletace: zásuvky, vypínače, svítidla': 'Встановлення розеток, вимикачів, світильників',
}
export const msTitle = (title: string, lang: 'ua' | 'cz') => lang === 'ua' ? (MS_UA[title] ?? title.replace(/^Vícepráce (D\d+):/, 'Додаткова робота $1:')) : title
export function workerFortnight(days: WorkerView['days'], today: string, length = 14, milestones: WorkerMilestone[] = []): FortnightDay[] {
  const start = new Date(today + 'T12:00:00Z')
  return Array.from({ length }, (_, i) => {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i)
    const date = d.toISOString().slice(0, 10), w = d.getUTCDay()
    const weekend = w === 0 || w === 6
    /* a working day before a deadline belongs to the first open milestone still due on or after it */
    const stage = weekend ? undefined : milestones.filter(m => m.due && m.due >= date && m.status !== 'accepted').sort((a, b) => a.due!.localeCompare(b.due!))[0]
    return { date, weekend, work: days.filter(x => x.date === date), due: milestones.filter(m => m.due === date && m.status !== 'accepted'), stage }
  })
}

/* SIMPLE-02: one row per run of identical days (same stage only, or free), not 14 copies of the same card. */
export type FortnightRun = { from: string; to: string; days: FortnightDay[] }
export function compactFortnight(days: readonly FortnightDay[]): FortnightRun[] {
  const sig = (d: FortnightDay) => d.work.length || d.due?.length ? null : d.stage ? 's:' + d.stage.title : d.weekend ? 'w' : 'f'
  const out: FortnightRun[] = []
  for (const d of days) {
    const last = out.at(-1), k = sig(d)
    if (last && k !== null && sig(last.days[0]) === k) { last.to = d.date; last.days.push(d) } else out.push({ from: d.date, to: d.date, days: [d] })
  }
  return out
}
