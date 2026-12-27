/* Import the owner's Excel timesheets: people with rates, hours per day, advances and bonuses, month by month.
   Preview first (what is new, what matches, sheet checks), then one click. Days already in the app are skipped, locked months too. */
import { useState } from 'react'
import readXlsxFile from 'read-excel-file/universal'
import type { createClient } from '@supabase/supabase-js'
import { TS_ISSUE_LABEL, parseTimesheets, personKey, type TsResult } from '../../domain/timesheetImport'
import type { PayMember } from '../../domain/payrollMonth'
import { crowns } from '../../domain/portfolio'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; ua: boolean; members: PayMember[]; projects: Map<string, string>; onDone: (month: string) => void; onClose: () => void }
type Res = { data: unknown; error: { message: string; code?: string } | null }
type Q = { select: (c: string) => Q; insert: (rows: object[]) => Q; eq: (c: string, v: string) => Q; gte: (c: string, v: string) => Q; lte: (c: string, v: string) => Q; in: (c: string, v: string[]) => Q; then: (ok: (r: Res) => void, bad?: (e: unknown) => void) => void }

const MONTH_UA = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень']
const MONTH_CZ = ['Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen', 'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec']
const kc = (n: number) => crowns(Math.round(n * 100))
const ask = (q: Q) => new Promise<Res>((ok, bad) => q.then(ok, bad))

export function TimesheetImport({ client, tenantId, ua, members, projects, onDone, onClose }: Props) {
  const [parsed, setParsed] = useState<TsResult | null>(null)
  const [fileName, setFileName] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [project, setProject] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const from = (t: string) => client.from(t) as unknown as Q
  const existing = (key: string) => members.find(m => personKey(m.name) === key)
  const monthLabel = (m: string) => (ua ? MONTH_UA : MONTH_CZ)[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4)

  async function read(file: File) {
    setNote(null); setParsed(null); setFileName(file.name)
    try {
      const r = parseTimesheets(await readXlsxFile(await file.arrayBuffer()))
      if (!r.months.length) { setNote(ua ? 'Табелів у файлі не знайдено. Потрібен аркуш: ставка | ім’я | години по днях | «год».' : 'Výkazy hodin v souboru nenalezeny.'); return }
      setParsed(r); setPicked(new Set(r.months.map(m => m.sheet)))
    } catch { setNote(ua ? 'Не вдалося прочитати файл. Потрібен .xlsx.' : 'Soubor se nepodařilo přečíst.') }
  }

  async function run() {
    if (!parsed) return
    setBusy(true); setNote(null)
    const done = { people: 0, hours: 0, days: 0, skipped: 0, advances: 0, locked: [] as string[], failed: [] as string[] }
    try {
      const ids = new Map<string, string>()
      for (const p of parsed.people) { const m = existing(p.key); if (m) ids.set(p.key, m.id) }
      const fresh = parsed.people.filter(p => !ids.has(p.key))
      if (fresh.length) {
        const r = await ask(from('crew_members').insert(fresh.map(p => ({ tenant_id: tenantId, name: p.name, hourly_rate_cents: p.rate ? Math.round(p.rate * 100) : null }))).select('id,name'))
        if (r.error) throw new Error(r.error.message)
        for (const row of r.data as { id: string; name: string }[]) { const p = fresh.find(x => x.name === row.name); if (p) ids.set(p.key, row.id) }
        done.people = fresh.length
      }
      for (const m of parsed.months.filter(x => picked.has(x.sheet))) {
        const end = m.month.slice(0, 8) + String(new Date(Date.UTC(+m.month.slice(0, 4), +m.month.slice(5, 7), 0)).getUTCDate()).padStart(2, '0')
        const lock = await ask(from('payroll_months').select('status').eq('tenant_id', tenantId).eq('month', m.month))
        if ((lock.data as { status: string }[] | null)?.some(x => x.status !== 'draft')) { done.locked.push(monthLabel(m.month)); continue }
        const have = await ask(from('crew_worklogs').select('member_id,work_date').eq('tenant_id', tenantId).gte('work_date', m.month).lte('work_date', end))
        const taken = new Set(((have.data ?? []) as { member_id: string; work_date: string }[]).map(x => x.member_id + x.work_date))
        const paid = await ask(from('crew_payouts').select('member_id,kind,amount_cents').eq('tenant_id', tenantId).eq('month', m.month))
        const paidKeys = new Set(((paid.data ?? []) as { member_id: string; kind: string; amount_cents: number }[]).map(x => x.member_id + x.kind + x.amount_cents))
        for (const p of m.people) {
          const id = ids.get(p.key); if (!id) continue
          const rows = Object.entries(p.hours).filter(([d]) => { const t = taken.has(id + d); if (t) done.skipped++; return !t })
            .map(([work_date, hours]) => ({ tenant_id: tenantId, member_id: id, project_id: project || null, work_date, hours, rate_cents: p.rate ? Math.round(p.rate * 100) : null, source: 'import' }))
          if (rows.length) {
            const r = await ask(from('crew_worklogs').insert(rows))
            if (r.error) done.failed.push(p.name + ' · ' + monthLabel(m.month) + (r.error.message.includes('daily_hours_limit') ? (ua ? ' (більше годин, ніж ліміт на день у профілі)' : ' (nad denní limit)') : ''))
            else { done.days += rows.length; done.hours += rows.reduce((a, x) => a + x.hours, 0) }
          }
          const pays = [...p.advances.map(a => ({ kind: 'advance', amount_cents: Math.round(a.amount * 100), paid_on: a.date })), ...(p.bonus > 0 ? [{ kind: 'bonus', amount_cents: Math.round(p.bonus * 100), paid_on: null }] : [])]
            .filter(x => !paidKeys.has(id + x.kind + x.amount_cents))
          if (pays.length) {
            const r = await ask(from('crew_payouts').insert(pays.map(x => ({ tenant_id: tenantId, member_id: id, month: m.month, source: 'import', ...x }))))
            if (!r.error) done.advances += pays.length
          }
        }
      }
      const latest = parsed.months.filter(x => picked.has(x.sheet)).map(x => x.month).sort().pop()
      setNote((ua ? `Готово: нових людей ${done.people}, днів ${done.days} (${done.hours} год), авансів і премій ${done.advances}.` : `Hotovo: lidí ${done.people}, dní ${done.days}.`)
        + (done.skipped ? (ua ? ` Пропущено днів, які вже були: ${done.skipped}.` : ` Přeskočeno: ${done.skipped}.`) : '')
        + (done.locked.length ? (ua ? ` Закриті місяці не змінювались: ${done.locked.join(', ')}.` : ` Uzamčené měsíce: ${done.locked.join(', ')}.`) : '')
        + (done.failed.length ? (ua ? ` Не записано: ${done.failed.join('; ')}.` : ` Nezapsáno: ${done.failed.join('; ')}.`) : ''))
      if (latest) onDone(latest)
      setParsed(null)
    } catch (e) { setNote((ua ? 'Імпорт зупинено: ' : 'Import zastaven: ') + (e instanceof Error ? e.message : String(e))) }
    finally { setBusy(false) }
  }

  return <section className="adv ts-import" aria-label={ua ? 'Імпорт табеля' : 'Import výkazu'}>
    <div className="pay-head"><b>{ua ? 'Імпорт табеля з Excel' : 'Import výkazu z Excelu'}</b><button type="button" className="home-btn" onClick={onClose}>{ua ? 'Закрити' : 'Zavřít'}</button></div>
    <p className="pay-note">{ua ? 'Аркуш на місяць: ставка | ім’я | години по днях | «год» | «ЗП» | «АВАНС». Місяць беремо з назви аркуша (srpen, Řaři, вересень…). Люди й ставки з’являться в бригаді.' : 'List na měsíc: sazba | jméno | hodiny po dnech | „hod“.'}</p>
    <label className="home-btn ts-file">{fileName || (ua ? 'Вибрати файл .xlsx' : 'Vybrat soubor .xlsx')}<input type="file" accept=".xlsx" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = '' }} /></label>
    {parsed && <>
      <div><span className="adv-q">{ua ? `Люди · ${parsed.people.length}` : `Lidé · ${parsed.people.length}`}</span>
        <ul className="ts-people">{parsed.people.map(p => { const m = existing(p.key)
          return <li key={p.key}><b>{p.name}</b> · {p.rate ? kc(p.rate) + (ua ? '/год' : '/h') : (ua ? 'без ставки' : 'bez sazby')}
            {' '}<span className={m ? 'risk-ok' : 'ts-new'}>{m ? (ua ? `уже є: ${m.name}` : `už je: ${m.name}`) : (ua ? 'новий' : 'nový')}</span>
            {p.aliases.length > 1 && <small> · {ua ? 'у таблиці як' : 'v tabulce jako'} {p.aliases.join(', ')}</small>}</li> })}</ul></div>
      <div><span className="adv-q">{ua ? 'Місяці' : 'Měsíce'}</span>
        <ul className="ts-months">{parsed.months.map(m => { const issues = [...new Set(m.people.flatMap(p => p.issues))]
          return <li key={m.sheet}><label className="crew-dialog-check"><input type="checkbox" checked={picked.has(m.sheet)} onChange={e => setPicked(s => { const n = new Set(s); if (e.target.checked) n.add(m.sheet); else n.delete(m.sheet); return n })} />
            <b>{monthLabel(m.month)}</b></label>
            <span>{ua ? `аркуш «${m.sheet}» · ${m.hours} год · людей: ${m.people.filter(p => p.total > 0).length} · ЗП ${kc(m.pay)}` : `list „${m.sheet}“ · ${m.hours} h`}{m.advances ? (ua ? ` · аванси ${kc(m.advances)}` : ` · zálohy ${kc(m.advances)}`) : ''}</span>
            {issues.length > 0 ? <small className="risk-warn">{issues.map(i => TS_ISSUE_LABEL[i][ua ? 0 : 1]).join(' · ')}</small> : <small className="risk-ok">{ua ? '✓ години й ЗП збігаються з таблицею' : '✓ sedí s tabulkou'}</small>}</li> })}</ul></div>
      <label>{ua ? 'На який об’єкт записати ці години' : 'Na kterou stavbu zapsat hodiny'}
        <select value={project} onChange={e => setProject(e.target.value)}><option value="">{ua ? 'Без об’єкта (у таблиці не вказано)' : 'Bez stavby'}</option>{[...projects].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <div className="pay-actions"><button type="button" className="home-btn primary" disabled={busy || picked.size === 0} onClick={() => void run()}>{busy ? (ua ? 'Імпортую…' : 'Importuji…') : (ua ? `Імпортувати ${picked.size} міс.` : `Importovat ${picked.size} měs.`)}</button></div>
    </>}
    {note && <p className="crew-notice" role="status">{note}</p>}
  </section>
}
