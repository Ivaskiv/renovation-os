/* Object screen domain (OBJECT-PARITY-01).
   Pure port of section 1 and the assistant logic of docs/preview/object_screen.html.
   Money is integer haléře (the preview calls them cents: 1/100 Kč, the same unit). No DOM, no I/O. */
import { FAQ, HELP, KEYS, STOP, TOURS, type FaqEntry, type Lang } from './objectScreenText.ts'

export { FAQ, HELP, KEYS, STAGE_CZ, TOURS } from './objectScreenText.ts'
export type { Lang, Tour, HelpText, FaqEntry } from './objectScreenText.ts'

export type Payer = 'we' | 'customer' | ''
export type Mat = { amount: string; payer: Payer; none: boolean }
export type Row = { id: string; name: string; qty: string; unit: string; price: string; mat?: Mat }
export type Group = { id: string; name: string; rows: Row[]; open?: boolean }
export type CostRow = { id: string; name: string; amount: string; payer: string; checked?: boolean; paid?: boolean }
export type CostGroup = { label: string; none: boolean; rows: CostRow[]; open?: boolean }
export type CostKey = 'materials' | 'transport' | 'labor' | 'other'
export type Costs = Record<CostKey, CostGroup>
export type ProjectInfo = { name: string; customer: string; phone: string; email: string; address: string; area: string; rooms: string; purchase: string; delivery: string; start: string; end: string; budget: string }
export type VersionStatus = 'draft' | 'sent' | 'approved' | 'rejected'
export type InvStatus = 'draft' | 'issued' | 'paid'
export type ObjectState = { project: ProjectInfo; groups: Group[]; costs: Costs; price: string; target: number; version: { n: number; status: VersionStatus; sentAt: string | null }; approved: boolean; started: boolean; inv: InvStatus[] }

export const UNITS = ['м²', 'м.п.', 'шт', 'год', 'кг', 'паушально', '']
export const CATS: CostKey[] = ['materials', 'transport', 'labor', 'other']
export const INV_PCT = [30, 25, 25, 20]

export function num(v: unknown): number {
  if (v === '' || v == null) return NaN
  const n = Number(String(v).replace(/[\s ]/g, '').replace(',', '.'))
  return isFinite(n) ? n : NaN
}
export function toCents(n: number): number { return Math.round(n * 100) }
/* UX-06: contact must be a real phone or email; dates read 14. 12. 2026 */
export function validPhone(v: string): boolean { const t = String(v || '').trim(); return /^\+?[0-9\s()-]{6,}$/.test(t) && t.replace(/\D/g, '').length >= 6 }
export function validEmail(v: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim()) }
export function fmtDate(iso: string): string { if (!iso) return '—'; const p = String(iso).split('-'); return p.length === 3 ? `${+p[2]}. ${+p[1]}. ${p[0]}` : String(iso) }
export function fmt(c: number): string { return (c / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Kč' }
export function pct(x: number): string { return (Math.round(x * 10) / 10).toLocaleString('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %' }
export function esc(s: unknown): string { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]) }
export function norm(s: unknown): string { return String(s == null ? '' : s).toLowerCase().replace(/[’`ʼ]/g, "'") }

/* Row amount rules: price × qty -> normal; unit "паушально" or (no unit and no qty) with price > 0 -> lump sum;
   anything else with content -> incomplete, not counted; no name, no qty, no price -> blank. */
export type RowAmount = { kind: 'blank' | 'lump' | 'normal' | 'incomplete'; cents: number; why?: string }
export function rowAmount(r: { name?: string; qty: string; unit: string; price: string }): RowAmount {
  const p = num(r.price), q = num(r.qty)
  const blank = String(r.name || '').trim() === '' && r.qty === '' && r.price === ''
  if (blank) return { kind: 'blank', cents: 0 }
  const lump = r.unit === 'паушально' || r.qty === '' /* owner's sheet: =IF(qty; price*qty; price) */
  if (lump) return p > 0 ? { kind: 'lump', cents: toCents(p) } : { kind: 'incomplete', cents: 0, why: 'немає ціни' }
  if (p > 0 && q > 0) return { kind: 'normal', cents: toCents(p * q) }
  if (q > 0) return { kind: 'incomplete', cents: 0, why: 'немає ціни' }
  if (p > 0) return { kind: 'incomplete', cents: 0, why: 'немає кількості' }
  return { kind: 'incomplete', cents: 0, why: 'немає ціни й кількості' }
}
export type Incomplete = { g: string; r: string; name: string; why?: string }
export type Totals = { total: number; groups: { id: string; sub: number }[]; incomplete: Incomplete[]; lump: number; counted: number }
export function estimateTotals(groups: Group[]): Totals {
  let total = 0, lump = 0, counted = 0
  const incomplete: Incomplete[] = []
  const gs = groups.map(g => {
    let sub = 0
    g.rows.forEach(r => {
      const a = rowAmount(r)
      if (a.kind === 'incomplete') incomplete.push({ g: g.id, r: r.id, name: r.name, why: a.why })
      else if (a.kind !== 'blank') { sub += a.cents; counted++; if (a.kind === 'lump') lump += a.cents }
    })
    total += sub
    return { id: g.id, sub }
  })
  return { total, groups: gs, incomplete, lump, counted }
}

/* Cost forecast (ESTIMATE-COST-01). C = materials under works paid by the contractor + "Мої витрати" rows paid by the contractor.
   Empty is NOT zero. Legacy "Матеріали" rows without confirmation are NOT summed: review request. */
export function matOf(r: Row): Mat { return r.mat || { amount: '', payer: '', none: false } }
export type Unknown = { type: 'payer' | 'mat' | 'amount' | 'group'; id: string; name: string; k?: CostKey }
export type Review = { id: string; rid: string; name: string; cents: number }
export type Forecast = { known: number; customer: number; matWorks: number; matExtra: number; legacyCents: number; rowsWe: number; counted: number; unknown: Unknown[]; review: Review[]; complete: boolean }
export function costForecast(s: { groups: Group[]; costs: Costs }): Forecast {
  let known = 0, customer = 0, matWorks = 0, matExtra = 0, rowsWe = 0, legacy = 0, counted = 0
  const unknown: Unknown[] = [], review: Review[] = []
  s.groups.forEach(g => { g.rows.forEach(r => {
    const a = rowAmount(r); if (a.kind === 'blank' || a.kind === 'incomplete') return
    counted++
    const m = matOf(r), amt = num(m.amount)
    if (m.none) return
    if (amt > 0 && m.payer === 'we') { known += toCents(amt); matWorks += toCents(amt); rowsWe++ }
    else if (amt > 0 && m.payer === 'customer') { customer += toCents(amt) }
    else if (amt > 0) unknown.push({ type: 'payer', id: 'm-' + r.id + '-amount', name: r.name || 'без назви' })
  }) })
  CATS.forEach(k => { const grp = s.costs[k]
    grp.rows.forEach(r => {
      const a = num(r.amount)
      if (!(a > 0)) { unknown.push({ type: 'amount', id: 'c-' + r.id + '-amount', name: r.name || 'без назви', k }); return }
      if (r.payer !== 'we') { customer += toCents(a); return }
      if (k === 'materials' && !r.checked) { review.push({ id: 'c-' + r.id + '-name', rid: r.id, name: r.name || 'без назви', cents: toCents(a) }); legacy += toCents(a); return }
      known += toCents(a); rowsWe++; if (k === 'materials') matExtra += toCents(a)
    })
    if (grp.rows.length === 0 && !grp.none) unknown.push({ type: 'group', id: 'cg-' + k, k, name: grp.label })
  })
  return { known, customer, matWorks, matExtra, legacyCents: legacy, rowsWe, counted, unknown, review, complete: counted > 0 && unknown.length === 0 && review.length === 0 }
}

/* Margin M = (P - C) / P ; C_max = (1 - t) * P. Needs a COMPLETE forecast; with a partial one only an upper bound. */
export type Margin =
  | { state: 'noPrice' }
  | { state: 'noCosts' }
  | { state: 'partial'; known: number; maxM: number; cmax: number; room: number }
  | { state: 'ok'; profit: number; m: number; cmax: number; reserve: number; status: 'ok' | 'warn' | 'bad' }
export function marginCalc(Pc: number, F: Pick<Forecast, 'complete' | 'known'>, t: number): Margin {
  if (!(Pc > 0)) return { state: 'noPrice' }
  const cmax = Math.round((1 - t / 100) * Pc)
  if (!F.complete) {
    if (!(F.known > 0)) return { state: 'noCosts' }
    return { state: 'partial', known: F.known, maxM: (Pc - F.known) / Pc * 100, cmax, room: cmax - F.known }
  }
  const profit = Pc - F.known, m = profit / Pc * 100, reserve = cmax - F.known
  const status = m >= t ? 'ok' : (m >= t - 5 ? 'warn' : 'bad')
  return { state: 'ok', profit, m, cmax, reserve, status }
}

/* Invoice schedule 30/25/25/20; the last invoice is the remainder so the sum equals the price. */
export function invoiceSchedule(Pc: number): { pct: number; cents: number }[] {
  const out: { pct: number; cents: number }[] = []
  let acc = 0
  INV_PCT.forEach((p, i) => {
    const c = i === INV_PCT.length - 1 ? Pc - acc : Math.round(Pc * p / 100)
    acc += c; out.push({ pct: p, cents: c })
  })
  return out
}
/* Cash position: received = paid invoices; paid costs = contractor cost rows marked paid (legacy materials excluded). */
export function cashPosition(Pc: number, inv: string[], costs: Record<string, { rows: { amount: string; payer: string; checked?: boolean; paid?: boolean }[] }>, known: number) {
  const sch = invoiceSchedule(Pc)
  let rec = 0, iss = 0, dr = 0
  sch.forEach((x, i) => { const st = inv[i]; if (st === 'paid') rec += x.cents; else if (st === 'issued') iss += x.cents; else dr += x.cents })
  let paidCosts = 0
  Object.keys(costs).forEach(k => { costs[k].rows.forEach(r => {
    const a = num(r.amount); if (!(a > 0) || r.payer !== 'we' || (k === 'materials' && !r.checked)) return; if (r.paid) paidCosts += toCents(a) }) })
  return { received: rec, issued: iss, draft: dr, paidCosts, toPay: Math.max(0, known - paidCosts), balance: rec - paidCosts }
}

/* Readiness: 7 checks mapped to 4 stages */
export type Check = { ok: boolean; detail: string }
export type Stage = { id: number; name: string; checks: number[]; target: string; done: boolean; cur: boolean; have: number; lock: boolean }
export type Readiness = { c: Record<number, Check>; stages: Stage[]; T: Totals; C: Forecast; P: number; hasContact: boolean; datesOk: boolean; sent: boolean }
export function readiness(s: ObjectState): Readiness {
  const T = estimateTotals(s.groups), C = costForecast(s), P = num(s.price), p = s.project
  const hasContact = validPhone(p.phone) || validEmail(p.email)
  const badContact = (p.phone.trim() !== '' && !validPhone(p.phone)) || (p.email.trim() !== '' && !validEmail(p.email))
  const datesOk = p.start !== '' && p.end !== '' && p.end >= p.start
  const sent = (s.version.status === 'sent' || s.version.status === 'approved')
  const c: Record<number, Check> = {}
  c[1] = { ok: T.total > 0, detail: T.total > 0 ? fmt(T.total) : 'немає жодної суми' }
  c[2] = { ok: T.total > 0 && T.incomplete.length === 0, detail: T.incomplete.length ? T.incomplete.length + ' рядків без суми' : (T.total > 0 ? 'усе враховано' : 'нічого перевіряти') }
  c[3] = { ok: hasContact, detail: hasContact ? 'контакт є' : (badContact ? 'контакт некоректний' : 'немає телефону або email') }
  c[4] = { ok: C.complete, detail: C.complete ? fmt(C.known) + (C.customer ? ' · платить замовник не входить' : '') : (C.known > 0 ? 'частково ' + fmt(C.known) + ' · уточнити ' + (C.unknown.length + C.review.length) : 'даних про витрати ще немає') }
  c[5] = { ok: P > 0, detail: P > 0 ? fmt(toCents(P)) : 'не вказана' }
  c[6] = { ok: datesOk, detail: datesOk ? 'дати задані' : 'дати не задані' }
  c[7] = { ok: sent || (c[1].ok && c[2].ok && c[3].ok && c[5].ok), detail: sent ? 'надіслано v' + s.version.n : ((c[1].ok && c[2].ok && c[3].ok && c[5].ok) ? 'можна надсилати' : 'є незакриті умови') }
  const stages: Stage[] = [
    { id: 1, name: 'Кошторис', checks: [1, 2, 5], target: 'sec-estimate', done: sent || s.started || (c[1].ok && c[2].ok && c[5].ok), cur: false, have: 0, lock: false },
    { id: 2, name: 'Надіслати', checks: [3, 7], target: 'sec-send', done: sent || s.started, cur: false, have: 0, lock: false },
    { id: 3, name: 'Почати роботу', checks: [6], target: 'sec-start', done: !!s.started, cur: false, have: 0, lock: false },
    { id: 4, name: 'Рахунки', checks: [], target: 'sec-invoices', done: !!s.started && s.inv.length > 0 && s.inv.every(x => x === 'paid'), cur: false, have: 0, lock: false },
  ]
  let cur = -1; stages.forEach((st, i) => { if (cur < 0 && !st.done) cur = i })
  stages.forEach((st, i) => {
    st.cur = i === cur; st.have = st.checks.filter(n => c[n].ok).length
    st.lock = i > cur && cur >= 0 && !(i === 1 && stages[0].done)
  })
  stages[1].lock = !stages[0].done; stages[2].lock = !s.approved; stages[3].lock = !s.approved
  return { c, stages, T, C, P, hasContact, datesOk, sent }
}

export function unkLabel(u: Unknown, cz: boolean): string {
  if (u.type === 'group') return cz ? ('potvrďte „' + u.name + '“: částka, nebo „žádné“') : ('підтвердіть «' + u.name + '»: сума або «немає»')
  if (u.type === 'amount') return cz ? ('částku nákladu „' + u.name + '“') : ('суму витрати «' + u.name + '»')
  if (u.type === 'payer') return cz ? ('kdo platí materiál u „' + u.name + '“') : ('хто платить матеріали під «' + u.name + '»')
  return cz ? ('materiály u práce „' + u.name + '“') : ('матеріали під роботою «' + u.name + '»')
}

export type NextAction = { t: string; d: string; btn: string; go?: string; act?: 'takePrice' | 'newVersion' | 'approve' | 'invNext'; i?: number; done?: boolean }
export function nextAction(s: ObjectState, R: Readiness): NextAction {
  const c = R.c
  /* No "enter the customer" step: the name has no update path yet (ORDER-02A), so asking for it was a dead end. */
  if (R.T.total === 0) return { t: 'Додайте роботи в кошторис', d: 'Заповніть кількість, одиницю й ціну хоча б одного рядка.', btn: 'До кошторису', go: 'sec-estimate' }
  if (R.T.incomplete.length) return { t: 'Заповніть ' + R.T.incomplete.length + ' ' + (R.T.incomplete.length === 1 ? 'рядок' : 'рядків') + ' без суми', d: 'Вони не входять у підсумок, доки немає ціни й кількості.', btn: 'Показати рядок', go: 'r-' + R.T.incomplete[0].r + '-price' }
  if (!s.approved && !s.started && !c[5].ok) return { t: 'Вкажіть договірну ціну', d: 'Можна взяти суму кошторису одним натисканням і змінити пізніше.', btn: 'Взяти з кошторису', act: 'takePrice' }
  if (!c[3].ok) return { t: 'Додайте контакт замовника', d: 'Без телефону або email кошторис не надіслати.', btn: 'До відомостей', go: 'f-phone' }
  if (s.version.status === 'rejected') return { t: 'Замовник відхилив версію v' + s.version.n, d: 'Внесіть правки й створіть нову версію.', btn: 'Створити v' + (s.version.n + 1), act: 'newVersion' }
  if (!R.sent) return { t: 'Надішліть кошторис замовнику', d: 'Надіслана версія фіксується й не змінюється.', btn: 'До надсилання', go: 'sec-send' }
  if (!s.approved) return { t: 'Чекаємо рішення замовника', d: 'Коли замовник погодить, позначте це тут.', btn: 'Позначити погодженим', act: 'approve' }
  if (!s.started && s.inv.length > 0 && s.inv.every(x => x === 'draft')) return { t: 'Виставте аванс', d: 'Кошторис погоджено. Аванс на матеріали — до закупівлі.', btn: 'До рахунків', act: 'invNext', i: 0 }
  if (!R.datesOk) return { t: 'Вкажіть дати робіт', d: 'Початок і завершення потрібні для графіка.', btn: 'До дат', go: 'f-start' }
  if (!s.started) return { t: 'Почніть роботу', d: 'Після старту відкриються рахунки.', btn: 'До старту', go: 'sec-start' }
  const k = s.inv.findIndex(x => x !== 'paid')
  if (k < 0) return { t: 'Усі рахунки оплачено', d: 'Отримано повну суму договору.', btn: 'До рахунків', go: 'sec-invoices', done: true }
  if (s.inv[k] === 'draft') return { t: 'Виставте рахунок ' + (k + 1), d: 'Графік уже порахований за ціною договору.', btn: 'Виставити', act: 'invNext', i: k }
  return { t: 'Чекаємо оплату рахунку ' + (k + 1), d: 'Коли гроші надійдуть, позначте рахунок оплаченим.', btn: 'Позначити оплаченим', act: 'invNext', i: k }
}

/* Deterministic facts from the owner's data (no LLM). */
export function facts(n: number, R: Readiness, lang: Lang, s: ObjectState): string[] {
  const cz = lang === 'cz', T = R.T, C = R.C, out: string[] = []
  const L = (u: string, c: string) => cz ? c : u
  if (n === 1) { out.push(L('Рядків враховано: ', 'Započtených řádků: ') + T.counted); out.push(L('Підсумок: ', 'Součet: ') + fmt(T.total)); if (T.lump) out.push(L('З них паушально: ', 'Z toho paušálně: ') + fmt(T.lump)) }
  if (n === 2) { if (T.incomplete.length) out.push(L('Без суми: ', 'Bez částky: ') + T.incomplete.map(x => x.name || L('без назви', 'bez názvu')).join(', ')); else out.push(L('Усі рядки враховані.', 'Všechny řádky jsou započteny.')) }
  if (n === 3) { out.push(L('Ім\'я клієнта: ', 'Jméno klienta: ') + (s.project.customer.trim() ? L('є', 'vyplněno') : L('немає', 'chybí'))); out.push(L('Контакт: ', 'Kontakt: ') + (R.hasContact ? L('є', 'je') : L('немає', 'chybí'))) }
  if (n === 4) { out.push((C.complete ? L('Прогноз витрат повний: ', 'Prognóza je úplná: ') : L('Відома частина (не повний прогноз): ', 'Známá část (ne úplná prognóza): ')) + (C.known > 0 || C.complete ? fmt(C.known) : '—'))
    if (C.matWorks) out.push(L('З них матеріали під роботами: ', 'Z toho materiál u prací: ') + fmt(C.matWorks))
    if (C.unknown.length) out.push(L('Уточнити: ', 'Upřesnit: ') + C.unknown.length + ' · ' + unkLabel(C.unknown[0], cz))
    if (C.review.length) out.push(L('Старі записи на перевірку: ', 'Staré záznamy ke kontrole: ') + C.review.length + ' (' + fmt(C.legacyCents) + L(', не враховані)', ', nezapočtené)'))
    if (C.customer) out.push(L('Платить замовник, не входить: ', 'Platí zákazník, nezahrnuto: ') + fmt(C.customer)) }
  if (n === 5) { const Pn = num(s.price)
    if (Pn > 0) { const Pc = toCents(Pn), M = marginCalc(Pc, C, s.target); out.push(L('Ціна договору: ', 'Cena smlouvy: ') + fmt(Pc)); if (M.state === 'ok') out.push(L('Маржа ', 'Marže ') + pct(M.m) + L(' при цілі ', ' při cíli ') + s.target + ' %'); if (M.state === 'partial') out.push(L('Маржа не підтверджена: не більше ', 'Marže není potvrzena: nejvýše ') + pct(M.maxM)) }
    else out.push(L('Ціна ще не вказана. Кошторис дає ', 'Cena není zadána. Rozpočet dává ') + fmt(T.total) + '.') }
  if (n === 6) { out.push(L('Початок: ', 'Začátek: ') + (s.project.start || '—')); out.push(L('Завершення: ', 'Konec: ') + (s.project.end || '—')) }
  if (n === 7) { out.push((R.c[1].ok && R.c[2].ok) ? L('Кошторис повний: так', 'Rozpočet je úplný: ano') : L('Кошторис повний: ні', 'Rozpočet je úplný: ne')); out.push(R.hasContact ? L('Контакт є', 'Kontakt je') : L('Контакту немає', 'Kontakt chybí')); out.push(R.P > 0 ? L('Ціна вказана', 'Cena je zadána') : L('Ціни немає', 'Cena chybí')) }
  return out
}

/* Owner analysis (decision-oriented). Callers pass the SAVED version. */
export type Decision = { kind: 'works' | 'clarify' | 'review' | 'price' | 'margin' | 'budget' | 'ready'; go: string; u?: Unknown; gap?: number; diff?: number }
export type OwnerBrief = { R: Readiness; F: Forecast; M: Margin; Pc: number; Bc: number; base: number; t: number; usesPrice: boolean; fit: { ok: boolean; diff: number } | null; decision: Decision }
export function ownerBrief(sv: ObjectState): OwnerBrief {
  const R = readiness(sv), T = R.T, F = R.C, Pn = num(sv.price), Pc = Pn > 0 ? toCents(Pn) : 0, bn = num(sv.project.budget), Bc = bn > 0 ? toCents(bn) : 0
  const base = Pc > 0 ? Pc : T.total, M = marginCalc(Pc, F, sv.target)
  let fit: OwnerBrief['fit'] = null
  if (Bc > 0 && base > 0) fit = base <= Bc ? { ok: true, diff: Bc - base } : { ok: false, diff: base - Bc }
  const u = F.unknown[0], rv = F.review[0]
  let decision: Decision
  if (!(T.total > 0)) decision = { kind: 'works', go: 'sec-estimate' }
  else if (u) decision = { kind: 'clarify', u, go: u.id }
  else if (rv) decision = { kind: 'review', go: rv.id }
  else if (!(Pc > 0)) decision = { kind: 'price', go: 'sec-price' }
  else if (M.state === 'ok' && M.status !== 'ok') decision = { kind: 'margin', go: 'sec-price', gap: -M.reserve }
  else if (fit && !fit.ok) decision = { kind: 'budget', go: 'sec-price', diff: fit.diff }
  else decision = { kind: 'ready', go: 'sec-send' }
  return { R, F, M, Pc, Bc, base, t: sv.target, usesPrice: Pc > 0, fit, decision }
}
/* Text of the owner analysis block; React renders the lists. Strings are plain text (no HTML). */
export function ownerBriefText(B: OwnerBrief, lang: Lang) {
  const cz = lang === 'cz', L = (u: string, c: string) => cz ? c : u
  const F = B.F, M = B.M, T = B.R.T, v: string[] = [], room: string[] = [], known: string[] = [], clar: string[] = []
  const what = B.usesPrice ? L('Ціна договору ', 'Cena smlouvy ') : L('Кошторис ', 'Rozpočet ')
  if (B.fit) v.push(B.fit.ok ? L('Бюджет: вкладаємось. ', 'Rozpočet: vejdeme se. ') + what + fmt(B.base) + L(' при бюджеті ', ' při rozpočtu ') + fmt(B.Bc) + '.' : L('Бюджет: не вкладаємось. ', 'Rozpočet: nevejdeme se. ') + what + fmt(B.base) + L(' вищий за бюджет ', ' je nad rozpočtem ') + fmt(B.Bc) + L(' на ', ' o ') + fmt(B.fit.diff) + '.')
  else v.push(B.Bc > 0 ? L('Немає ціни або суми кошторису, щоб порівняти з бюджетом.', 'Chybí cena nebo součet rozpočtu pro srovnání.') : L('Бюджет замовника не вказано, тому відповісти, чи вкладаємось, не можна.', 'Rozpočet zákazníka není zadán, nelze říct, zda se vejdeme.'))
  if (M.state === 'ok') v.push(L('Маржа ', 'Marže ') + pct(M.m) + L(' при цілі ', ' při cíli ') + B.t + ' %' + (M.status === 'ok' ? L(': ціль досягнута.', ': cíl splněn.') : L(': нижче цілі.', ': pod cílem.')))
  else if (M.state === 'partial') v.push(L('Маржа не підтверджена: за відомими витратами вона не більше ', 'Marže není potvrzena: podle známých nákladů nejvýše ') + pct(M.maxM) + L('. Невідомі витрати її лише зменшать.', '. Neznámé náklady ji jen sníží.'))
  else if (M.state === 'noPrice') v.push(L('Договірної ціни ще немає, маржу не порахувати.', 'Cena smlouvy zatím není, marži nelze spočítat.'))
  else v.push(L('Маржу не порахувати: даних про витрати ще немає.', 'Marži nelze spočítat: data o nákladech zatím chybí.'))
  if (B.fit && B.fit.ok) room.push(L('До бюджету замовника лишається ', 'Do rozpočtu zákazníka zbývá ') + fmt(B.fit.diff) + L(' на матеріали й інші складові ціни, яких ще немає в кошторисі.', ' na materiál a další složky ceny, které v rozpočtu ještě nejsou.'))
  if (M.state === 'partial') room.push(M.room >= 0 ? L('Щоб тримати ціль маржі, на ще невідомі витрати можна витратити не більше ', 'Aby cíl marže držel, na dosud neznámé náklady lze vydat nejvýše ') + fmt(M.room) + '.' : L('Відомі витрати вже перевищують допустимі для цілі маржі на ', 'Známé náklady už překračují přípustné pro cíl marže o ') + fmt(-M.room) + '.')
  if (M.state === 'ok') room.push(M.reserve >= 0 ? L('Резерв до цілі маржі: ', 'Rezerva do cíle marže: ') + fmt(M.reserve) + '.' : L('Перевитрата до цілі маржі: ', 'Překročení oproti cíli marže: ') + fmt(-M.reserve) + '.')
  if (!room.length) room.push(L('Порахується, коли будуть бюджет або ціна договору й відомі витрати.', 'Spočítá se, až bude rozpočet nebo cena smlouvy a známé náklady.'))
  known.push(L('Роботи за кошторисом: ', 'Práce dle rozpočtu: ') + fmt(T.total) + ' (' + T.counted + L(' рядків)', ' řádků)'))
  known.push(L('Витрати підрядника, що відомі: ', 'Známé náklady zhotovitele: ') + (F.known > 0 ? fmt(F.known) + (F.complete ? '' : L(' — відома частина, не підтверджений повний прогноз', ' — známá část, ne potvrzená úplná prognóza')) : '—'))
  if (F.matWorks) known.push(L('З них матеріали під роботами: ', 'Z toho materiál u prací: ') + fmt(F.matWorks))
  if (F.customer) known.push(L('Платить замовник, не входить: ', 'Platí zákazník, nezahrnuto: ') + fmt(F.customer))
  const mats = F.unknown.filter(x => x.type === 'mat' || x.type === 'payer'), others = F.unknown.filter(x => x.type === 'group' || x.type === 'amount')
  if (mats.length) clar.push(L('Матеріали під роботами (' + mats.length + '): ', 'Materiály u prací (' + mats.length + '): ') + mats.slice(0, 3).map(x => x.name).join(', ') + (mats.length > 3 ? L(' та ще ', ' a ještě ') + (mats.length - 3) : ''))
  if (others.length) clar.push(L('Не підтверджено в «Моїх витратах»: ', 'Nepotvrzeno v „Mých nákladech“: ') + others.map(x => x.name).join(', '))
  if (F.review.length) clar.push(L('Старі записи матеріалів, не враховані (можливий дубль): ', 'Staré záznamy materiálů, nezapočtené (možný duplikát): ') + F.review.length + ' · ' + fmt(F.legacyCents))
  if (!clar.length) clar.push(L('Усе потрібне для прогнозу відомо.', 'Vše potřebné pro prognózu je známo.'))
  const D = B.decision
  let dtxt: string
  if (D.kind === 'works') dtxt = L('Додайте в кошторис роботи з кількістю й ціною', 'Přidejte do rozpočtu práce s množstvím a cenou')
  else if (D.kind === 'clarify') dtxt = L('Уточніть: ', 'Upřesněte: ') + unkLabel(D.u!, cz) + (F.unknown.length > 1 ? L(' (ще ' + (F.unknown.length - 1) + ')', ' (ještě ' + (F.unknown.length - 1) + ')') : '')
  else if (D.kind === 'review') dtxt = L('Перевірте старі записи матеріалів: це дубль матеріалів під роботами чи додаткова закупівля?', 'Zkontrolujte staré záznamy materiálů: duplikát materiálu u prací, nebo další nákup?')
  else if (D.kind === 'price') dtxt = L('Вкажіть договірну ціну', 'Zadejte cenu smlouvy')
  else if (D.kind === 'margin') dtxt = L('Маржа нижче цілі: підніміть ціну або зменште витрати на ', 'Marže pod cílem: zvyšte cenu nebo snižte náklady o ') + fmt(D.gap!)
  else if (D.kind === 'budget') dtxt = L('Ціна вища за бюджет на ' + fmt(D.diff!) + ': підготуйте обґрунтування', 'Cena je nad rozpočtem o ' + fmt(D.diff!) + ': připravte zdůvodnění')
  else dtxt = L('Даних для рішення достатньо: можна надсилати кошторис', 'Dat pro rozhodnutí je dost: lze odeslat rozpočet')
  return { verdict: v, room, known, clar, decision: dtxt, go: D.go }
}

/* Assistant remarks: drive the bell (launcher + check icons) and the notes list. */
export type Note = { n: number; sev: 'warn' | 'bad' | 'info'; t: string; go: string }
/* Notes speak the asked language directly (names stay as typed), so the Czech panel never shows Ukrainian text. */
export function assistantNotes(s: ObjectState, R: Readiness, lang: Lang = 'ua'): Note[] {
  const n: Note[] = [], F = R.C, T = R.T, P = R.P > 0 ? toCents(R.P) : 0, M = marginCalc(P, F, s.target), bud = num(s.project.budget), cz = lang === 'cz'
  const L = (ua: string, c: string) => cz ? c : ua
  if (T.incomplete.length) { const first = T.incomplete[0].name || L('без назви', 'bez názvu'), more = T.incomplete.length > 1 ? L(' та ін.', ' a další') : ''
    n.push({ n: 2, sev: 'warn', t: L('Не враховано рядків кошторису: ', 'Nezapočítané řádky rozpočtu: ') + T.incomplete.length + (cz ? ' („' + first + '“' : ' («' + first + '»') + more + ')', go: 'r-' + T.incomplete[0].r + '-name' }) }
  if (F.unknown.length) { const u = F.unknown[0], label = unkLabel(u, cz), more = F.unknown.length > 1 ? L(' (ще ', ' (ještě ') + (F.unknown.length - 1) + ')' : ''
    /* «підтвердіть …» is already a request; the others need «Уточніть …» in front. */
    n.push({ n: 4, sev: 'warn', t: (u.type === 'group' ? label.charAt(0).toUpperCase() + label.slice(1) : L('Уточніть ', 'Upřesněte ') + label) + more, go: u.id }) }
  if (F.review.length) n.push({ n: 4, sev: 'warn', t: L('Старі записи матеріалів не враховані (', 'Staré záznamy materiálu nejsou započtené (') + F.review.length + ', ' + fmt(F.legacyCents) + L('): можливий дубль матеріалів під роботами', '): možná duplicita materiálu u prací'), go: F.review[0].id })
  if (M.state === 'ok' && M.status !== 'ok') n.push({ n: 5, sev: M.status === 'bad' ? 'bad' : 'warn', t: L('Маржа ', 'Marže ') + pct(M.m) + L(' нижче цілі ', ' je pod cílem ') + s.target + L(' %: зменшіть витрати на ', ' %: snižte náklady o ') + fmt(-M.reserve) + L(' або підніміть ціну', ' nebo zvyšte cenu'), go: 'sec-price' })
  if (M.state === 'partial' && M.room < 0) n.push({ n: 5, sev: 'bad', t: L('Відомі витрати вже перевищують межу цілі маржі на ', 'Známé náklady už překračují hranici cílové marže o ') + fmt(-M.room), go: 'sec-price' })
  if (P > 0 && bud > 0 && P > toCents(bud)) n.push({ n: 5, sev: 'warn', t: L('Ціна вища за бюджет замовника на ', 'Cena je vyšší než rozpočet zákazníka o ') + fmt(P - toCents(bud)), go: 'sec-price' })
  if (T.total > 0 && !(P > 0) && F.complete) n.push({ n: 5, sev: 'info', t: L('Вкажіть договірну ціну: прогноз витрат уже повний', 'Zadejte smluvní cenu: odhad nákladů je už úplný'), go: 'sec-price' })
  if (T.total > 0 && !R.hasContact) n.push({ n: 3, sev: 'info', t: L('Немає контакту замовника: без нього кошторис не надіслати', 'Chybí kontakt na zákazníka: bez něj rozpočet neodešlete'), go: 'f-phone' })
  return n
}
export function costLines(s: ObjectState): { name: string; c: number }[] {
  const L: { name: string; c: number }[] = []
  s.groups.forEach(g => { g.rows.forEach(r => { const a = num(matOf(r).amount); if (a > 0 && matOf(r).payer === 'we') L.push({ name: 'матеріали: ' + (r.name || 'без назви'), c: toCents(a) }) }) })
  CATS.forEach(k => { s.costs[k].rows.forEach(r => { const a = num(r.amount); if (a > 0 && r.payer === 'we' && !(k === 'materials' && !r.checked)) L.push({ name: r.name || 'без назви', c: toCents(a) }) }) })
  return L.sort((a, b) => b.c - a.c)
}

/* Knowledge: FAQ and tours */
export function faqFind(q: string): { f: FaqEntry; s: number }[] {
  const t = norm(q), out: { f: FaqEntry; s: number }[] = []
  FAQ.forEach(f => { let s = 0; if (norm(f.q) === t) s = 99; else f.k.forEach(k => { if (t.indexOf(k) >= 0) s += k.length >= 8 ? 2 : 1 }); if (s) out.push({ f, s }) })
  return out.sort((a, b) => b.s - a.s)
}
export type Reply = { html: string; go?: string | null; tour?: string | null; tours?: { id: string; t: string }[]; chips?: string[]; support?: boolean; autoTour?: string }
export function faqReply(q: string): Reply | null {
  const h = faqFind(q); if (!h.length) return null; const f = h[0].f
  return { html: '<b>' + f.q + '</b><br>' + f.a, go: f.go || null, tour: f.tour || null, chips: h.slice(1, 3).map(x => x.f.q), support: !!f.support }
}
export function tourFind(t: string) { return TOURS.filter(x => x.kw.some(k => t.indexOf(k) >= 0))[0] || null }

/* Portfolio search: pure functions over a list of objects. In production the list holds only the current tenant's real objects. */
export type PortfolioObject = { id: string; live?: boolean; name: string; alias?: string[]; status: string; price: number; margin: number | null; partial?: boolean; paid: number; of: number; note?: string; works: string[]; lines: string[] }
function pfLine(o: PortfolioObject): string {
  const m = o.margin != null ? 'маржа ' + pct(o.margin) : (o.partial ? 'маржа не підтверджена' : 'маржі ще немає')
  return '<b>' + esc(o.name) + '</b> · ' + esc(o.status) + ' · ' + fmt(o.price) + ' · ' + m + (o.of ? ' · оплачено ' + o.paid + ' з ' + o.of : '')
}
function pfNote(list: PortfolioObject[]): string { return list.some(o => !o.live) ? '<br><small>Дані інших ставб у демо умовні.</small>' : '' }
export function pfNamed(q: string, list: PortfolioObject[]): Reply | null {
  const t = norm(q), hit = list.filter(o => t.indexOf(norm(o.name)) >= 0 || (o.alias || []).some(a => t.indexOf(a) >= 0))
  if (!hit.length) return null
  const o = hit[0], extra = o.note ? '<br>' + esc(o.note) : ''
  return { html: pfLine(o) + extra + pfNote(hit), go: o.live ? 'sec-summary' : null }
}
export function pfMetric(q: string, list: PortfolioObject[], target: number): Reply | null {
  const t = norm(q); let sel: PortfolioObject[] | null = null, title = ''
  if (/не оплач|неоплач|борг|винн|заборгован/.test(t)) { sel = list.filter(o => o.of > 0 && o.paid < o.of); title = 'Ставби з неоплаченими рахунками' }
  else if (/низьк\w* марж|марж\w* (нижч|низьк)|збитков/.test(t)) { sel = list.filter(o => o.margin != null && o.margin < target); title = 'Ставби з маржею нижче цілі ' + target + ' %' }
  else if (/без відповіді|чекаємо відповід|чекають/.test(t)) { sel = list.filter(o => /без відповіді/.test(o.status)); title = 'Чекають відповіді замовника' }
  else if (/усі ставб|всі ставб|мої ставб|мої об|статус|що по ставб|список ставб/.test(t)) { sel = list; title = 'Ваші ставби' }
  if (!sel) return null
  return { html: '<b>' + title + ': ' + sel.length + '</b>' + (sel.length ? '<ul>' + sel.map(o => '<li>' + pfLine(o) + '</li>').join('') + '</ul>' : '<br>Таких немає.') + pfNote(sel) }
}
export function pfText(q: string, list: PortfolioObject[]): Reply | null {
  const toks = norm(q).split(/[^a-zа-яіїєґ0-9čšřžýáíéěůúňťď]+/).filter(w => w.length >= 4 && !STOP.some(s => w.indexOf(s) === 0))
  if (!toks.length) return null
  const hits: { o: PortfolioObject; where: string[] }[] = []
  list.forEach(o => { const where: string[] = []; toks.forEach(w => { const stem = w.slice(0, Math.max(4, w.length - 2)); (o.works || []).concat(o.lines || []).forEach(x => { if (x.indexOf(stem) >= 0 && where.indexOf(x) < 0) where.push(x) }) }); if (where.length) hits.push({ o, where }) })
  if (!hits.length) return null
  return { html: '<b>Знайшов у ставбах: ' + hits.length + '</b><ul>' + hits.map(h => '<li><b>' + esc(h.o.name) + '</b>: ' + h.where.slice(0, 4).map(esc).join(', ') + ' · ' + esc(h.o.status) + '</li>').join('') + '</ul>' + pfNote(hits.map(h => h.o)) }
}
/* The current object as a portfolio entry (real data only). */
export function liveObj(s: ObjectState): PortfolioObject {
  const R = readiness(s), B = ownerBrief(s), M = B.M, works: string[] = [], lines: string[] = []
  s.groups.forEach(g => { g.rows.forEach(r => { works.push(norm(r.name)) }) })
  CATS.forEach(k => { s.costs[k].rows.forEach(r => { lines.push(norm(r.name)) }) })
  const st = s.started ? 'Роботи тривають' : (s.version.status === 'sent' ? 'Кошторис надіслано' : (s.version.status === 'approved' ? 'Погоджено' : 'Чернетка кошторису'))
  return { id: 'live', live: true, name: s.project.name, alias: ['тестов'], status: st, price: B.Pc || R.T.total, margin: M.state === 'ok' ? M.m : null, partial: M.state === 'partial', paid: s.inv.filter(x => x === 'paid').length, of: s.started ? 4 : 0, works, lines }
}

/* Chat answers: deterministic intents over verified numbers. `list` defaults to the current object only. */
export function chatReply(q: string, s: ObjectState, list: PortfolioObject[] = [liveObj(s)], lang: Lang = 'ua'): Reply {
  const t = norm(q), R = readiness(s), B = ownerBrief(s), F = B.F, M = B.M, ns = assistantNotes(s, R, lang), out: string[] = []
  let go: string | null = null
  const ul = (a: string[]) => '<ul>' + a.map(x => '<li>' + x + '</li>').join('') + '</ul>'
  const what = B.usesPrice ? 'ціна договору ' : 'кошторис '
  if (/покаж\w* як|проведи|покрок|навчи|як (скласти|зробити|надіслати|виставити|зрозуміти)|підкажи як/.test(t) || /^тур/.test(t)) {
    const tu = tourFind(t); if (tu) return { html: 'Запускаю підказку «' + tu.t + '»: кроків ' + tu.steps.length + '. Далі і Назад кнопками, Esc закриває.', autoTour: tu.id }
    return { html: 'Оберіть підказку:', tours: TOURS.map(x => ({ id: x.id, t: x.t })) }
  }
  const nm = pfNamed(q, list); if (nm) return nm
  const mt = pfMetric(q, list, B.t); if (mt) return mt
  if (/вклада[єе]мось|вистачить бюджет/.test(t)) {
    if (B.fit) out.push(B.fit.ok ? 'Так, вкладаємось: ' + what + fmt(B.base) + ' при бюджеті ' + fmt(B.Bc) + ', запас ' + fmt(B.fit.diff) + '.' : 'Ні: ' + what + fmt(B.base) + ' вищий за бюджет ' + fmt(B.Bc) + ' на ' + fmt(B.fit.diff) + '. Потрібне обґрунтування або знижка.')
    else out.push(B.Bc > 0 ? 'Немає ціни або кошторису, щоб порівняти з бюджетом.' : 'Бюджет замовника не вказано, тож відповісти не можу.')
    if (M.state === 'partial') out.push('Маржа при цьому не підтверджена: прогноз витрат неповний.')
    go = B.Bc > 0 ? 'sec-price' : 'f-budget'
  } else if (/оптиміз|скороти|зменшити витрат|економ/.test(t)) {
    const ln = costLines(s).slice(0, 3)
    if (M.state === 'partial' || M.state === 'noCosts') { out.push('Оптимізувати зараз зарано: прогноз витрат неповний, і будь-яка економія порахується хибно. Спершу уточніть позицій: ' + (F.unknown.length + F.review.length) + '.'); const u0 = F.unknown[0] || F.review[0]; go = u0 ? u0.id : 'sec-costs' }
    else if (M.state === 'ok') { if (M.status === 'ok') out.push('Маржа ' + pct(M.m) + ' уже в цілі, резерв ' + fmt(M.reserve) + '. Оптимізація не обов\'язкова.'); else { out.push('До цілі ' + B.t + ' % бракує ' + fmt(-M.reserve) + '. Варіанти: зменшити витрати на цю суму або підняти ціну до ' + fmt(Math.ceil(F.known / (1 - B.t / 100))) + '.'); go = 'sec-price' } }
    else out.push('Спершу вкажіть договірну ціну, тоді буде від чого рахувати.')
    if (ln.length) out.push('Найбільші відомі витрати, де шукати економію: ' + ln.map(x => esc(x.name) + ' (' + fmt(x.c) + ')').join('; ') + '.')
    out.push('Це арифметика, а не рішення: міняти постачальника чи ціну вирішуєте ви.')
  } else if (/ризик|зауваж|перевір\w* (ризик|об)/.test(t)) {
    if (ns.length) { out.push('Зауважень: ' + ns.length + '.'); out.push(ul(ns.map(x => esc(x.t)))); go = ns[0].go }
    else out.push('Критичних зауважень немає за даними на екрані.')
    if (F.customer) out.push('Поза прогнозом лишається те, що платить замовник: ' + fmt(F.customer) + '. Переконайтесь, що це зафіксовано в договорі.')
  } else if (/що (треба )?уточни|чого бракує|не вистачає даних/.test(t)) {
    if (F.unknown.length || F.review.length) { out.push('Бракує даних:'); out.push(ul(F.unknown.slice(0, 5).map(x => esc(unkLabel(x, false))).concat(F.review.length ? ['старі записи матеріалів на перевірку: ' + F.review.length] : []))); go = (F.unknown[0] || F.review[0]).id }
    else out.push('Для прогнозу витрат усе відомо.')
  } else if (/яка (в мене )?марж|мій прибуток|скільки заробл/.test(t)) {
    if (M.state === 'ok') out.push('Маржа ' + pct(M.m) + ', прибуток ' + fmt(M.profit) + ' (ціль ' + B.t + ' %).')
    else if (M.state === 'partial') out.push('Підтвердженої маржі ще немає: за відомими витратами вона не більше ' + pct(M.maxM) + '. Прибуток порахується, коли прогноз буде повний.')
    else if (M.state === 'noPrice') out.push('Немає договірної ціни, маржу не порахувати.')
    else out.push('Даних про витрати ще немає, маржу не порахувати.')
    go = 'sec-price'
  } else if (/що (мені )?робити далі|наступний крок|що далі/.test(t)) {
    const na = nextAction(s, R); out.push('<b>' + esc(na.t) + '.</b> ' + esc(na.d)); go = na.go || null
  } else {
    const fq = faqReply(q); if (fq) return fq
    const tx = pfText(q, list); if (tx) return tx
    return { html: 'Не знайшов відповіді в довідці й у ваших ставбах. Спробуйте іншими словами або оберіть питання. Якщо питання про тариф чи помилку, його можна передати підтримці.', chips: [FAQ[3].q, FAQ[9].q, FAQ[5].q], support: true }
  }
  return { html: out.join(''), go }
}

/* Context for the single help system: ids, check status, aggregates. Never names, contacts or payment data. */
export function assistantContext(s: ObjectState, R: Readiness, n: number, projectId: string) {
  const M = marginCalc(R.P > 0 ? toCents(R.P) : 0, R.C, s.target), cur = R.stages.filter(x => x.cur)[0]
  return { projectId,
    check: n ? { id: n, key: KEYS[n], status: R.c[n].ok ? 'done' : 'open' } : null,
    state: { stage: cur ? cur.id : 4, rows: { counted: R.T.counted, incomplete: R.T.incomplete.length }, estimateTotalCents: R.T.total, costs: { knownCents: R.C.known, complete: R.C.complete, unclearItems: R.C.unknown.length, legacyToReview: R.C.review.length, customerPaidCents: R.C.customer }, priceSet: R.P > 0, marginState: M.state === 'ok' ? M.status : M.state, contactPresent: R.hasContact, datesSet: R.datesOk, version: { n: s.version.n, status: s.version.status } } }
}

export function helpFor(n: number, lang: Lang) { return HELP[n][lang] }

/* UX-09 calculators (approved preview «Екран об'єкта» v1797029442-d4ab).
   Area by rooms: Σ length × width, rounded to 0.01 m²; valid only when every room has both sizes > 0.
   Material: need = area × rate × (1 + waste %); packs = ceil(need ÷ pack) — you cannot buy part of a bag;
   amount = packs × pack price. No result (null, not 0) while area, rate, pack or price is missing. */
export type Room = { name: string; l: string; w: string }
export function roomsArea(rooms: Room[]): { ok: boolean; total: number } {
  let total = 0, ok = rooms.length > 0
  for (const r of rooms) { const l = num(r.l), w = num(r.w); if (l > 0 && w > 0) total += l * w; else ok = false }
  return { ok, total: Math.round(total * 100) / 100 }
}
export function matCalc(c: { area: string; rate: string; waste: string; pack: string; price: string }): { need: number; packs: number; cents: number } | null {
  const a = num(c.area), r = num(c.rate), k = num(c.pack), pr = num(c.price)
  let w = num(c.waste); if (!(w >= 0)) w = 0
  if (!(a > 0 && r > 0 && k > 0 && pr > 0)) return null
  const need = a * r * (1 + w / 100), packs = Math.ceil(need / k - 1e-9)
  return { need: Math.round(need * 10) / 10, packs, cents: toCents(packs * pr) }
}
/* Demo presets from the preview: the owner changes rate, pack and price in the dialog (TZ: «у превʼю вони демонстраційні»). */
export const MAT_PRESETS: { n: string; rate: number | ''; ru: string; pack: number | ''; pu: string; price: number | '' }[] = [
  { n: 'Плитковий клей', rate: 5, ru: 'кг/м²', pack: 25, pu: 'кг', price: 220 },
  { n: 'Затірка для швів', rate: 0.4, ru: 'кг/м²', pack: 5, pu: 'кг', price: 260 },
  { n: 'Шпаклівка фінішна', rate: 1.2, ru: 'кг/м²', pack: 20, pu: 'кг', price: 390 },
  { n: 'Фарба інтер\'єрна, 2 шари', rate: 0.3, ru: 'л/м²', pack: 10, pu: 'л', price: 1450 },
  { n: 'Ґрунтовка', rate: 0.15, ru: 'л/м²', pack: 10, pu: 'л', price: 520 },
  { n: 'Наливна підлога 10 мм', rate: 15, ru: 'кг/м²', pack: 25, pu: 'кг', price: 310 },
  { n: 'Своє значення', rate: '', ru: 'на м²', pack: '', pu: 'од.', price: '' },
]
