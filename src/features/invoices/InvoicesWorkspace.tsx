/* Sidebar «Фактури»: every invoice of every object in one list — filters, search, month, totals,
   PDF and "paid" right in the row. Rules live in src/domain/invoiceList.ts; status changes use set_project_invoice_status. */
import { useEffect, useMemo, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { daysLate, filterInvoices, invoiceListTotals, invoiceState, issueMonths, type InvoiceFilter, type ListInvoice } from '../../domain/invoiceList'
import { isDemoName } from '../../domain/demoWorkspace'
import { getDemoMode, inMode } from '../../app/demoMode'
import { crowns } from '../../domain/portfolio'
import { lifecycleError, type Invoice } from '../objectScreen/useLifecycle'
import { czDate, invoiceDocKind, printInvoice } from '../objectScreen/invoicePdf'
import './invoices.css'
import { ScInvoicesPanel } from './ScInvoicesPanel'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; language: 'ua' | 'cz'; onOpenProject: (id: string) => void }
type Full = ListInvoice & { raw: Invoice }
const COLUMNS = 'id,project_id,number,kind,title,amount_cents,issued_on,due_on,paid_on,status,variable_symbol,snapshot'
const KIND = { advance: ['аванс', 'záloha'], progress: ['проміжна', 'průběžná'], final: ['кінцева', 'konečná'] } as const

async function load(client: Client, tenantId: string): Promise<Full[]> {
  const [inv, proj] = await Promise.all([
    client.from('project_invoices').select(COLUMNS).eq('tenant_id', tenantId),
    client.from('projects').select('id,name').eq('tenant_id', tenantId),
  ])
  if (inv.error) throw inv.error
  if (proj.error) throw proj.error
  const names = new Map(((proj.data ?? []) as { id: string; name: string }[]).map(p => [p.id, p.name]))
  const demo = getDemoMode()
  return ((inv.data ?? []) as (Invoice & { project_id: string })[]).filter(r => inMode(names.get(r.project_id), demo)).map(r => ({
    id: r.id, projectId: r.project_id, projectName: names.get(r.project_id) ?? '—', number: r.number, kind: r.kind, title: r.title,
    amountCents: Number(r.amount_cents) || 0, issuedOn: r.issued_on, dueOn: r.due_on, paidOn: r.paid_on, status: r.status, raw: r,
  }))
}

export function InvoicesWorkspace({ client, tenantId, language, onOpenProject }: Props) {
  const [side, setSide] = useState<'customers' | 'subs'>('customers')
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }))
  const [list, setList] = useState<Full[] | null>(null), [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<InvoiceFilter>('open'), [search, setSearch] = useState(''), [month, setMonth] = useState('')
  const [paidOn, setPaidOn] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; err?: boolean } | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let live = true
    load(client, tenantId).then(v => { if (live) { setList(v); setFailed(false) } }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [client, tenantId, revision])

  const totals = useMemo(() => invoiceListTotals(list ?? [], today, getDemoMode()), [list, today])
  const shown = useMemo(() => filterInvoices(list ?? [], filter, search, today, month) as Full[], [list, filter, search, today, month])
  const months = useMemo(() => issueMonths(list ?? []), [list])

  async function mark(i: Full, action: 'paid' | 'unpaid') {
    setBusy(true); setNote(null)
    const { error } = await client.rpc('set_project_invoice_status' as never, { p_tenant_id: tenantId, p_invoice_id: i.id, p_action: action, p_paid_on: action === 'paid' ? (paidOn[i.id] || today) : null } as never)
    setBusy(false)
    if (error) { setNote({ text: lifecycleError(error), err: true }); return }
    setNote({ text: i.number + (action === 'paid' ? L(': оплачено', ': zaplaceno') : L(': знову очікує оплату', ': znovu čeká na platbu')) })
    setRevision(v => v + 1)
  }

  function pdf(i: Full) {
    try { printInvoice(i.raw) } catch { setNote({ text: L('Не вдалося відкрити друк. Дозвольте спливні вікна й спробуйте ще раз.', 'Tisk se nepodařilo otevřít. Povolte vyskakovací okna a zkuste to znovu.'), err: true }) }
  }

  const filters: [InvoiceFilter, string][] = [['open', L('Очікують', 'Čekají')], ['overdue', L('Прострочені', 'Po splatnosti')], ['paid', L('Оплачені', 'Zaplacené')], ['cancelled', L('Скасовані', 'Zrušené')], ['all', L('Усі', 'Vše')]]
  const monthLabel = (m: string) => new Intl.DateTimeFormat(ua ? 'uk-UA' : 'cs-CZ', { month: 'long', year: 'numeric' }).format(new Date(m + '-15T12:00:00Z'))

  return <div className="content inv-page">
    <header className="home-head"><div><p className="home-eyebrow">{L('Усі фактури всіх об’єктів · ДЕМО у підсумки не входить', 'Všechny faktury všech staveb · DEMO se nepočítá')}</p><h1>{L('Фактури', 'Faktury')}</h1></div></header>

    <div className="home-filter" role="group" aria-label={L('Чиї фактури', 'Čí faktury')}>
      <button type="button" aria-pressed={side === 'customers'} onClick={() => setSide('customers')}>{L('Замовникам', 'Zákazníkům')}</button>
      <button type="button" aria-pressed={side === 'subs'} onClick={() => setSide('subs')}>{L('Від підрядників', 'Od subdodavatelů')}</button>
    </div>
    {side === 'subs' ? <section className="home-panel inv-panel"><ScInvoicesPanel client={client} language={language} onOpenProject={onOpenProject} /></section> : <>
    <section className="home-kpis inv-kpis" aria-label={L('Підсумки', 'Souhrn')}>
      <article><span>{L('Виставлено', 'Vystaveno')}</span><strong>{list ? crowns(totals.issuedCents) : '—'}</strong><small>{L('без скасованих', 'bez zrušených')}</small></article>
      <article><span>{L('Отримано', 'Přijato')}</span><strong>{list ? crowns(totals.paidCents) : '—'}</strong><small>{L('оплачені фактури', 'zaplacené faktury')}</small></article>
      <article><span>{L('Очікуємо', 'Očekáváme')}</span><strong>{list ? crowns(totals.openCents) : '—'}</strong><small>{L('ще не оплачено', 'zatím nezaplaceno')}</small></article>
      <article className={totals.overdueCount ? 'alert' : ''}><span>{L('Прострочено', 'Po splatnosti')}</span><strong>{list ? crowns(totals.overdueCents) : '—'}</strong><small>{totals.overdueCount ? L(`фактур: ${totals.overdueCount}`, `faktur: ${totals.overdueCount}`) : L('усе вчасно', 'vše včas')}</small></article>
    </section>

    <section className="home-panel inv-panel">
      <div className="inv-controls">
        <div className="home-filter" role="group" aria-label={L('Фільтр', 'Filtr')}>
          {filters.map(([f, label]) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{label} <b>{totals.count[f]}</b></button>)}
        </div>
        <div className="inv-search">
          <select aria-label={L('Місяць виставлення', 'Měsíc vystavení')} value={month} onChange={e => setMonth(e.target.value)}>
            <option value="">{L('Усі місяці', 'Všechny měsíce')}</option>{months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <input type="search" placeholder={L('Номер, об’єкт…', 'Číslo, stavba…')} aria-label={L('Пошук фактур', 'Hledat faktury')} value={search} onChange={e => setSearch(e.target.value)} />
        </div>
      </div>
      {note && <p className={'bill-msg' + (note.err ? ' err' : '')} role="status">{note.text}</p>}
      {failed && <p className="bill-empty" role="alert">{L('Не вдалося завантажити фактури.', 'Faktury se nepodařilo načíst.')} <button type="button" className="home-link" onClick={() => setRevision(v => v + 1)}>{L('Спробувати ще', 'Zkusit znovu')}</button></p>}
      {!list && !failed && <p className="bill-empty" role="status">{L('Завантажуємо фактури…', 'Načítáme faktury…')}</p>}
      {list && list.length === 0 && <p className="bill-empty">{L('Фактур ще немає. Їх виставляють на екрані об’єкта після погодження кошторису або у «Фінансах» за місяць роботи.', 'Zatím žádné faktury. Vystavují se na obrazovce stavby po schválení rozpočtu nebo ve «Financích» za měsíc práce.')}</p>}
      {list && list.length > 0 && shown.length === 0 && <p className="bill-empty">{L('У цьому фільтрі фактур немає.', 'V tomto filtru nejsou žádné faktury.')}</p>}
      {shown.length > 0 && <ul className="inv-list">{shown.map(i => {
        const s = invoiceState(i, today), demo = isDemoName(i.projectName), late = s === 'overdue' ? daysLate(i.dueOn, today) : 0
        return <li key={i.id} className={'inv-row ' + s}>
          <div className="inv-what"><strong>{i.number}{demo && <em className="inv-demo">ДЕМО</em>}</strong>
            <button type="button" className="home-link inv-project" onClick={() => onOpenProject(i.projectId)}>{i.projectName}</button>
            <small>{KIND[i.kind][ua ? 0 : 1]} · {L('виставлено', 'vystaveno')} {czDate(i.issuedOn)} · {L('до', 'splatnost')} {czDate(i.dueOn)}</small></div>
          <div className="inv-sum"><b>{crowns(i.amountCents)}</b>
            <span className={'inv-badge ' + s}>{s === 'paid' ? L('оплачено ', 'zaplaceno ') + czDate(i.paidOn) : s === 'cancelled' ? L('скасовано', 'zrušeno') : s === 'overdue' ? L(`прострочено ${late} дн.`, `po splatnosti ${late} dní`) : L('очікує оплату', 'čeká na platbu')}</span></div>
          <div className="inv-acts">
            {s !== 'cancelled' && invoiceDocKind(i.raw) !== 'blocked' && <button type="button" className="home-btn" onClick={() => pdf(i)}>PDF</button>}
            {(s === 'open' || s === 'overdue') && <><input type="date" aria-label={L('Дата оплати ', 'Datum platby ') + i.number} value={paidOn[i.id] ?? today} min={i.issuedOn} max={today} onChange={e => { const v = e.target.value; setPaidOn(p => ({ ...p, [i.id]: v })) }} />
              <button type="button" className="home-btn primary" disabled={busy} onClick={() => void mark(i, 'paid')}>{L('Оплачено', 'Zaplaceno')}</button></>}
            {s === 'paid' && <button type="button" className="home-link" disabled={busy} onClick={() => void mark(i, 'unpaid')}>{L('Не оплачено', 'Nezaplaceno')}</button>}
          </div>
        </li>
      })}</ul>}
    </section>
    </>}
  </div>
}
