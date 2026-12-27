/* Owner timesheets from Excel (one sheet per month): rate | name | hours per day … | год | ЗП | (ЗП+) | ЗП без авансу | АВАНС | dated advances …
   The month comes from the sheet name (header dates are often copied from another month); the year from the first date in the header.
   Pure: rows in, people/hours/advances out, with checks against the sheet's own totals. Nothing is saved here. */

type Cell = unknown
export type SheetIn = { sheet: string; data: Cell[][] }
export type TsAdvance = { amount: number; date: string | null }
export type TsPerson = { name: string; key: string; rate: number; hours: Record<string, number>; total: number; bonus: number; advances: TsAdvance[]; sheetHours: number | null; sheetPay: number | null; issues: TsIssue[] }
export type TsIssue = 'hours_mismatch' | 'pay_mismatch' | 'day_outside_month' | 'no_rate' | 'odd_hours'
export type TsMonth = { sheet: string; month: string; monthFrom: 'name' | 'header'; people: TsPerson[]; hours: number; pay: number; advances: number }
export type TsResult = { months: TsMonth[]; people: { key: string; name: string; rate: number; aliases: string[] }[] }

const norm = (v: Cell) => String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
const asDate = (v: Cell): Date | null => v instanceof Date && !Number.isNaN(v.getTime()) ? v : null
const asNum = (v: Cell): number | null => typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^-?\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(',', '.')) : null
const iso = (d: Date) => d.toISOString().slice(0, 10)
const pad = (n: number) => String(n).padStart(2, '0')

/* Czech and Ukrainian month names, with the spellings seen in real sheets ("Řaři" for září). */
const MONTHS: [string, number][] = [['cervenec', 7], ['cerven', 6], ['leden', 1], ['unor', 2], ['brezen', 3], ['duben', 4], ['kveten', 5], ['srpen', 8], ['zari', 9], ['rari', 9],
  ['rijen', 10], ['listopad', 11], ['prosinec', 12], ['сiчень', 1], ['січень', 1], ['лютий', 2], ['березень', 3], ['квітень', 4], ['травень', 5], ['червень', 6], ['липень', 7],
  ['серпень', 8], ['вересень', 9], ['жовтень', 10], ['листопад', 11], ['грудень', 12]]
export function monthFromName(name: string): number | null {
  const n = norm(name)
  for (const [word, m] of MONTHS) if (n.startsWith(norm(word))) return m
  return null
}

/* A timesheet sheet: the header has many dates from column C and a "год"/"hod" total column after them. */
function layout(head: Cell[]) {
  const first = head.findIndex((v, i) => i >= 1 && asDate(v) !== null)
  if (first < 0) return null
  const total = head.findIndex((v, i) => i > first && /^(год|hod)/.test(norm(v)))
  if (total < 0 || total - first < 20) return null
  const pay = head.findIndex((v, i) => i > total && norm(v) === 'зп')
  const bonus = head.findIndex((v, i) => i > total && norm(v) === 'зп+')
  const advance = head.findIndex((v, i) => i > total && /^(аванс|zaloha)/.test(norm(v)))
  const advanceCols = advance < 0 ? [] : head.map((_, i) => i).filter(i => i > advance && i < advance + 15)
  return { first, total, pay, bonus, advance, advanceCols }
}

export function isTimesheet(sheet: SheetIn): boolean { return !!sheet.data[0] && layout(sheet.data[0]) !== null }

export function parseTimesheets(sheets: readonly SheetIn[]): TsResult {
  const months: TsMonth[] = []
  const templates: TsPerson[][] = []
  for (const s of sheets) {
    const head = s.data[0]; if (!head) continue
    const L = layout(head); if (!L) continue
    const firstDate = asDate(head[L.first])!
    const byName = monthFromName(s.sheet)
    const year = firstDate.getUTCFullYear(), mon = byName ?? firstDate.getUTCMonth() + 1
    const month = `${year}-${pad(mon)}-01`
    const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate()
    const people: TsPerson[] = []
    for (const row of s.data.slice(1)) {
      const name = typeof row[1] === 'string' ? row[1].trim() : ''
      if (!name) continue
      const rate = asNum(row[0]) ?? 0
      const hours: Record<string, number> = {}
      const issues: TsIssue[] = []
      for (let c = L.first; c < L.total; c++) {
        const h = asNum(row[c]); if (h === null || h === 0) continue
        const day = c - L.first + 1
        if (day > daysInMonth) { issues.push('day_outside_month'); continue }
        if (h < 0 || h > 24) { issues.push('odd_hours'); continue }
        hours[`${year}-${pad(mon)}-${pad(day)}`] = h
      }
      const total = Object.values(hours).reduce((a, b) => a + b, 0)
      const sheetHours = asNum(row[L.total]), sheetPay = L.pay >= 0 ? asNum(row[L.pay]) : null
      if (sheetHours !== null && Math.abs(sheetHours - total) > 0.01) issues.push('hours_mismatch')
      if (sheetPay !== null && Math.abs(sheetPay - total * rate) > 0.5) issues.push('pay_mismatch')
      if (!rate && total) issues.push('no_rate')
      const bonus = L.bonus >= 0 ? asNum(row[L.bonus]) ?? 0 : 0
      const advances: TsAdvance[] = []
      for (const c of L.advanceCols) {
        const amount = asNum(row[c]); if (amount === null || amount <= 0) continue
        const d = asDate(head[c])
        const inMonth = d && d.getUTCFullYear() === year && d.getUTCMonth() + 1 === mon
        advances.push({ amount, date: inMonth ? iso(d) : null })
      }
      people.push({ name, key: personKey(name), rate, hours, total, bonus, advances, sheetHours, sheetPay, issues: [...new Set(issues)] })
    }
    if (!people.length) continue
    /* An empty template month only lists people; it gives names and rates but no month to import. */
    const worked = people.some(p => p.total > 0 || p.advances.length > 0 || p.bonus > 0)
    if (!worked) { templates.push(people); continue }
    months.push({ sheet: s.sheet, month, monthFrom: byName ? 'name' : 'header', people,
      hours: people.reduce((a, p) => a + p.total, 0), pay: people.reduce((a, p) => a + p.total * p.rate + p.bonus, 0),
      advances: people.reduce((a, p) => a + p.advances.reduce((x, y) => x + y.amount, 0), 0) })
  }
  months.sort((a, b) => a.month.localeCompare(b.month) || a.sheet.localeCompare(b.sheet))
  return { months, people: mergePeople([...months, ...templates.map(people => ({ people }) as TsMonth)]) }
}

/* The same person across months: same letters ignoring case and diacritics, or one typo apart ("Narar" = "Nazar").
   The rate is the one from the latest month. Each month row gets the merged key. */
export function personKey(name: string) { return norm(name).replace(/[^a-zа-яіїєґ0-9 ]/g, '') }
function close(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length] <= 1
}
function mergePeople(months: TsMonth[]) {
  const out: { key: string; name: string; rate: number; aliases: string[]; worked: boolean }[] = []
  for (const m of months) for (const p of m.people) {
    /* Same rate and the same first four letters is the same person too ("Volodia" = "Volodymyr"). */
    const found = out.find(o => close(o.key, p.key) || (!!p.rate && o.rate === p.rate && o.key.length >= 4 && p.key.length >= 4 && o.key.slice(0, 4) === p.key.slice(0, 4)))
    if (found) {
      p.key = found.key
      if (!found.aliases.includes(p.name)) found.aliases.push(p.name)
      if (p.rate) found.rate = p.rate
      /* Prefer the spelling of a month where the person actually worked, then the nicer-cased one. */
      if (p.total > 0 && (!found.worked || found.name === found.name.toUpperCase())) { found.name = p.name; found.worked = true }
    } else out.push({ key: p.key, name: p.name, rate: p.rate, aliases: [p.name], worked: p.total > 0 })
  }
  return out.map(({ key, name, rate, aliases }) => ({ key, name: name === name.toUpperCase() ? name[0] + name.slice(1).toLowerCase() : name, rate, aliases }))
}

export const TS_ISSUE_LABEL: Record<TsIssue, [string, string]> = {
  hours_mismatch: ['Сума годин не збігається з колонкою «год»', 'Součet hodin nesedí se sloupcem „hod“'],
  pay_mismatch: ['ЗП в таблиці ≠ години × ставка', 'Mzda v tabulce ≠ hodiny × sazba'],
  day_outside_month: ['Є години в дні, якого немає в цьому місяці', 'Hodiny ve dni, který v měsíci není'],
  no_rate: ['Немає ставки', 'Chybí sazba'],
  odd_hours: ['Дивна кількість годин (більше 24)', 'Podivný počet hodin'],
}
