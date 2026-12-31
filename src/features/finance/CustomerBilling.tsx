/* Customer invoices on the finance page: the deadline calendar (what to issue, what to collect) and
   one-click monthly invoices for finished months of work. Rules and numbers come from src/domain/monthlyBilling.ts. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { billingCalendar, DUE_DAYS, monthEnd, monthName, monthlySuggestions, type BillingInvoice, type BillingProject, type MonthWork } from '../../domain/monthlyBilling'
import { getDemoMode, inMode } from '../../app/demoMode'
import { averageRate, HOURS_PER_DAY, laborCents } from '../../domain/schedulePlanner'
import { contractPriceCents, crowns } from '../../domain/portfolio'
import { lifecycleError, type Invoice } from '../objectScreen/useLifecycle'
import { printInvoice, invoiceDocKind } from '../objectScreen/invoicePdf'
import { CompanyProfileEditor } from '../company/CompanyProfile'
import { INVOICE_REQUIRED } from '../company/requiredFields'
import type { WorkingEstimate } from '../estimates/types'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
type Props = { client: Client; tenantId: string; language: 'ua' | 'cz'; today: string }
type Data = { projects: BillingProject[]; invoices: (BillingInvoice & { id: string })[]; work: MonthWork[]; periods: boolean }
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>

const rows = async (q: PromiseLike<{ data: unknown; error: unknown }>) => { const r = await q; if (r.error) throw r.error; return (r.data ?? []) as Row[] }
const str = (v: unknown) => typeof v === 'string' ? v : ''
const short = (iso: string) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.'
const INVOICE_COLUMNS = 'id,project_id,number,kind,amount_cents,status,issued_on,due_on'

async function loadBilling(client: Client, tenantId: string, today: string): Promise<Data> {
  const from = (t: string) => client.from(t)
  const [projects, estimates, members, logs, assigned] = await Promise.all([
    rows(from('projects').select('id,name,estimate_status,work_status,approved_contract_cents').eq('tenant_id', tenantId).eq('estimate_status', 'approved')),
    rows(from('project_working_estimates').select('project_id,document').eq('tenant_id', tenantId)),
    rows(from('crew_members').select('hourly_rate_cents,active').eq('tenant_id', tenantId)),
    rows(from('crew_worklogs').select('project_id,work_date,hours').eq('tenant_id', tenantId)).catch(() => [] as Row[]),
    rows(from('crew_assignments').select('project_id,work_date').eq('tenant_id', tenantId).lt('work_date', today)),
  ])
  let periods = true
  const invoices = await rows(from('project_invoices').select(INVOICE_COLUMNS + ',period_month').eq('tenant_id', tenantId))
    .catch(() => { periods = false; return rows(from('project_invoices').select(INVOICE_COLUMNS).eq('tenant_id', tenantId)) })
  const docs = new Map(estimates.map(e => [str(e.project_id), e.document as WorkingEstimate]))
  const rate = averageRate(members.filter(m => m.active !== false).map(m => Number(m.hourly_rate_cents) || null))
  const byMonth = (list: Row[], value: (r: Row) => number) => {
    const m = new Map<string, number>()
    for (const r of list) { const k = str(r.project_id) + '|' + str(r.work_date).slice(0, 7) + '-01'; m.set(k, (m.get(k) ?? 0) + value(r)) }
    return m
  }
  const logged = byMonth(logs, r => Number(r.hours ?? 0) / HOURS_PER_DAY), planned = byMonth(assigned, () => 1)
  const work = [...new Set([...logged.keys(), ...planned.keys()])].map(k => ({ projectId: k.split('|')[0], month: k.split('|')[1], days: Math.max(logged.get(k) ?? 0, planned.get(k) ?? 0) }))
  /* ДЕМО is never part of billing: its object, work and invoices are left out. */
  const real = projects.filter(p => inMode(str(p.name), getDemoMode())), realIds = new Set(real.map(p => str(p.id)))
  return {
    periods, work: work.filter(w => realIds.has(w.projectId)),
    projects: real.map(p => {
      const doc = docs.get(str(p.id)), labor = laborCents(doc)
      return { id: str(p.id), name: str(p.name), workStatus: str(p.work_status), contractCents: contractPriceCents(p.approved_contract_cents as number | null, doc?.contractPrice), totalDays: labor && rate ? labor / (rate * HOURS_PER_DAY) : null }
    }),
    invoices: invoices.filter(i => realIds.has(str(i.project_id))).map(i => ({ id: str(i.id), projectId: str(i.project_id), number: str(i.number), kind: str(i.kind) as BillingInvoice['kind'], amountCents: Number(i.amount_cents), status: str(i.status) as BillingInvoice['status'], issuedOn: str(i.issued_on), dueOn: str(i.due_on), periodMonth: str(i.period_month) || null })),
  }
}

export function CustomerBilling({ client, tenantId, language, today }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => ua ? u : c
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean; invoice?: Invoice } | null>(null)
  const [needCompany, setNeedCompany] = useState<null | (() => void)>(null)
  const [version, setVersion] = useState(0)
  const rpc = useCallback<Rpc>((fn, args) => (client.rpc.bind(client) as unknown as (this: unknown, f: string, a: Record<string, unknown>) => ReturnType<Rpc>).call(client, fn, args), [client])

  useEffect(() => {
    let live = true
    loadBilling(client, tenantId, today).then(d => { if (live) { setData(d); setFailed(false) } }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [client, tenantId, today, version])

  if (failed) return <section className="home-panel bill"><h2>{L('Рахунки клієнтам', 'Faktury zákazníkům')}</h2><p role="alert">{L('Не вдалося завантажити рахунки. Оновіть сторінку.', 'Faktury se nepodařilo načíst. Obnovte stránku.')}</p></section>
  if (!data) return <section className="home-panel bill"><p role="status">{L('Завантаження рахунків…', 'Načítání faktur…')}</p></section>

  const names = new Map(data.projects.map(p => [p.id, p.name]))
  const suggestions = data.periods ? monthlySuggestions(data.projects, data.invoices, data.work, today) : []
  const calendar = billingCalendar(suggestions, data.invoices, names, today)
  const keyOf = (s: { projectId: string; month: string }) => s.projectId + '|' + s.month
  const amountOf = (s: (typeof suggestions)[number]) => { const typed = amounts[keyOf(s)]; if (typed === undefined) return s.amountCents; const n = Math.round(Number(typed.replace(/\s/g, '').replace(',', '.')) * 100); return Number.isFinite(n) && n > 0 ? n : null }

  async function issue(s: (typeof suggestions)[number]) {
    const cents = amountOf(s); if (!cents) return
    setBusy(true); setMessage(null)
    const { data: inv, error } = await rpc('create_project_invoice', { p_tenant_id: tenantId, p_project_id: s.projectId, p_kind: 'progress', p_amount_cents: cents, p_title: '', p_due_days: DUE_DAYS, p_period_month: s.month })
    setBusy(false)
    if (error) {
      const text = String((error as { message?: unknown }).message ?? '')
      if (text.includes('company_profile_incomplete')) { setNeedCompany(() => () => void issue(s)); return }
      setMessage({ text: text.includes('period_invoiced') ? L('За цей місяць рахунок уже є.', 'Za tento měsíc faktura už je.') : lifecycleError(error), error: true }); setVersion(v => v + 1); return
    }
    setMessage({ text: L(`Рахунок ${(inv as Invoice).number} за ${monthName(s.month, true)} виставлено.`, `Faktura ${(inv as Invoice).number} za ${monthName(s.month, false)} vystavena.`), invoice: inv as Invoice })
    setVersion(v => v + 1)
  }
  async function paid(id: string) {
    setBusy(true); setMessage(null)
    const { error } = await rpc('set_project_invoice_status', { p_tenant_id: tenantId, p_invoice_id: id, p_action: 'paid', p_paid_on: today })
    setBusy(false)
    if (error) setMessage({ text: lifecycleError(error), error: true })
    setVersion(v => v + 1)
  }

  return <>
    <section className="home-panel bill" aria-labelledby="bill-cal">
      <h2 id="bill-cal">{L('Календар строків', 'Kalendář termínů')}</h2>
      <p className="bill-lead">{L('Що виставити і що отримати. Рахунок за місяць робіт виставляйте до 15-го наступного місяця (дата виконання, DUZP, — останній день місяця).', 'Co vystavit a co přijmout. Fakturu za měsíc prací vystavte do 15. následujícího měsíce (DUZP = poslední den měsíce).')}</p>
      {calendar.length === 0 ? <p className="bill-empty">{L('Найближчі 45 днів строків немає. Усе виставлено й оплачено вчасно.', 'V příštích 45 dnech nejsou žádné termíny.')}</p> :
        <ul className="bill-cal">{calendar.map((c, i) => <li key={i} className={c.overdue ? 'late' : ''}><b className="bill-date">{short(c.date)}</b>
          <span>{c.kind === 'issue' ? L(`Виставити рахунок за ${monthName(c.month, true)} — «${c.name}»`, `Vystavit fakturu za ${monthName(c.month, false)} — „${c.name}“`) : L(`Оплата ${c.number} — «${c.name}», ${crowns(c.amountCents)}`, `Platba ${c.number} — „${c.name}“, ${crowns(c.amountCents)}`)}
            {c.overdue && <small>{c.kind === 'issue' ? L('прострочено', 'po termínu') : L('прострочено — нагадайте клієнту', 'po splatnosti — připomeňte zákazníkovi')}</small>}</span>
          {c.kind === 'issue' && <button type="button" onClick={() => document.getElementById('bill-' + c.projectId + '-' + c.month)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>{L('Виставити', 'Vystavit')}</button>}
          {c.kind === 'due' && <button type="button" disabled={busy} onClick={() => { const inv = data.invoices.find(x => x.number === c.number && x.projectId === c.projectId); if (inv) void paid(inv.id) }}>{L('Оплачено сьогодні', 'Zaplaceno dnes')}</button>}</li>)}</ul>}
    </section>
    <section className="home-panel bill" aria-labelledby="bill-month">
      <h2 id="bill-month">{L('Рахунки за місяць робіт', 'Faktury za měsíc prací')}</h2>
      {!data.periods && <p className="crew-notice">{L('Щомісячні рахунки увімкнуться після оновлення бази.', 'Měsíční faktury se zapnou po aktualizaci databáze.')}</p>}
      {data.periods && suggestions.length === 0 && <p className="bill-empty">{L('Усі завершені місяці робіт уже виставлені. Наступний рахунок з’явиться тут 1-го числа.', 'Všechny ukončené měsíce jsou vyfakturované.')}</p>}
      {suggestions.length > 0 && <ul className="bill-list">{suggestions.map(s => { const cents = amountOf(s), p = data.projects.find(x => x.id === s.projectId)
        return <li key={keyOf(s)} id={'bill-' + s.projectId + '-' + s.month} className={s.overdue ? 'late' : ''}>
          <div className="bill-what"><b>{s.name}</b><span>{L(`${monthName(s.month, true)}: ${s.days} людино-днів`, `${monthName(s.month, false)}: ${s.days} člověkodnů`)}{s.share !== null ? ` · ${Math.round(s.share * 100)} % ${L('роботи', 'díla')}` : ''}</span>
            <small>{L(`DUZP ${short(monthEnd(s.month))} · виставити до ${short(s.deadline)}`, `DUZP ${short(monthEnd(s.month))} · vystavit do ${short(s.deadline)}`)}{p?.contractCents ? ' · ' + L('договір ', 'smlouva ') + crowns(p.contractCents) : ''}</small></div>
          <label className="bill-amount">{L('Сума, Kč', 'Částka, Kč')}<input inputMode="decimal" className={cents ? '' : 'pl-need'} placeholder={L('вкажіть', 'zadejte')} value={amounts[keyOf(s)] ?? (s.amountCents ? String(s.amountCents / 100) : '')} onChange={e => setAmounts(a => ({ ...a, [keyOf(s)]: e.target.value }))} />
            {s.amountCents === null && <small>{L('Немає «Праці» в кошторисі або ставок — впишіть суму.', 'Chybí „Práce“ v rozpočtu nebo sazby — zadejte částku.')}</small>}</label>
          <button type="button" className="home-btn primary" disabled={busy || !cents} onClick={() => void issue(s)}>{L('Виставити рахунок', 'Vystavit fakturu')}</button></li> })}</ul>}
      {needCompany && <div className="inv-company"><p className="crew-notice">{L('Для рахунку потрібні дані вашої фірми. Заповніть поля з * — і рахунок виставиться одразу.', 'Pro fakturu chybí údaje firmy. Vyplňte pole s * a faktura se hned vystaví.')}</p>
        <CompanyProfileEditor client={client} tenantId={tenantId} language={language} startEditing required={INVOICE_REQUIRED} saveLabel={L('ЗБЕРЕГТИ Й ВИСТАВИТИ РАХУНОК', 'ULOŽIT A VYSTAVIT FAKTURU')} onSaved={() => { const go = needCompany; setNeedCompany(null); go() }} /></div>}
      {message && <p className={'bill-msg' + (message.error ? ' err' : '')} role={message.error ? 'alert' : 'status'}>{message.text}
        {message.invoice && invoiceDocKind(message.invoice) !== 'blocked' && <button type="button" onClick={() => message.invoice && printInvoice(message.invoice)}>{L('Відкрити PDF', 'Otevřít PDF')}</button>}</p>}
    </section>
  </>
}
