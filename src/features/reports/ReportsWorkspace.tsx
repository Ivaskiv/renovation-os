/* Sidebar «Звітність»: profit per object for a month or the whole time, totals, export to Excel (CSV) for the accountant.
   Rules live in src/domain/reports.ts; own costs come from the estimate exactly as on the object screen. */
import { useEffect, useMemo, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { buildReport, reportCsv, reportMonths, type ReportInvoice, type ReportLog, type ReportPeriod, type ReportProject, type ReportReceipt } from '../../domain/reports'
import { ReceiptsPanel, type Receipt } from './ReceiptsPanel'
import { getDemoMode } from '../../app/demoMode'
import '../files/files.css'
import { contractPriceCents, crowns } from '../../domain/portfolio'
import { costForecast } from '../../domain/objectScreen'
import { toScreenModel } from '../../domain/objectScreenAdapter'
import { validWorkingEstimate } from '../estimates/utils/estimate'
import type { PayKind } from '../../domain/payroll'
import '../invoices/invoices.css'
import './reports.css'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; language: 'ua' | 'cz'; onOpenProject: (id: string) => void }
type Data = { projects: ReportProject[]; invoices: ReportInvoice[]; logs: ReportLog[]; kinds: Map<string, PayKind>; receipts: Receipt[] }
type Row = Record<string, unknown>
const str = (v: unknown) => typeof v === 'string' ? v : ''
const num = (v: unknown) => Number(v) || 0

async function rows(q: PromiseLike<{ data: unknown; error: unknown }>) { const r = await q; if (r.error) throw r.error; return (r.data ?? []) as Row[] }

/* Own costs the company pays (materials, transport, other) from the estimate, without labor rows — labor comes from the timesheet. */
function ownCosts(doc: unknown, p: Row): number {
  if (!validWorkingEstimate(doc)) return 0
  try {
    const s = toScreenModel(doc, { id: str(p.id), name: str(p.name), customer_name: str(p.customer_name) }, null).state
    const labor = s.costs.labor.rows.reduce((t, r) => t + (r.payer === 'we' ? Math.round((Number(String(r.amount).replace(',', '.')) || 0) * 100) : 0), 0)
    return Math.max(0, costForecast(s).known - labor)
  } catch { return 0 }
}

export async function loadReportData(client: Client, tenantId: string): Promise<Data> {
  const from = (t: string) => client.from(t)
  const [projects, estimates, invoices, logs, members, files] = await Promise.all([
    rows(from('projects').select('id,name,customer_name,work_status,approved_contract_cents').eq('tenant_id', tenantId)),
    rows(from('project_working_estimates').select('project_id,document').eq('tenant_id', tenantId)),
    rows(from('project_invoices').select('project_id,amount_cents,status,issued_on,paid_on').eq('tenant_id', tenantId)),
    rows(from('crew_worklogs').select('project_id,member_id,work_date,hours,rate_cents').eq('tenant_id', tenantId)),
    rows(from('crew_members').select('id,engagement,name').eq('tenant_id', tenantId)),
    rows(from('project_files').select('id,project_id,kind,path,handover_id,defect_id,caption,amount_cents,vendor,receipt_date,confirmed,source,created_at,member_id').eq('tenant_id', tenantId).eq('kind', 'receipt')).catch(() => [] as Row[]),
  ])
  const names = new Map(projects.map(p => [str(p.id), str(p.name)])), people = new Map(members.map(m => [str(m.id), str(m.name)]))
  const docs = new Map(estimates.map(e => [str(e.project_id), e.document]))
  return {
    projects: projects.map(p => {
      const doc = docs.get(str(p.id)) as { contractPrice?: string } | undefined
      return { id: str(p.id), name: str(p.name), customer: str(p.customer_name), workStatus: str(p.work_status), contractCents: contractPriceCents(p.approved_contract_cents as number | null, doc?.contractPrice) ?? 0, ownCostsCents: ownCosts(doc, p) }
    }),
    invoices: invoices.map(i => ({ projectId: str(i.project_id), amountCents: num(i.amount_cents), status: str(i.status) as ReportInvoice['status'], issuedOn: str(i.issued_on), paidOn: str(i.paid_on) || null })),
    logs: logs.map(l => ({ projectId: str(l.project_id) || null, memberId: str(l.member_id), workDate: str(l.work_date), hours: num(l.hours), rateCents: l.rate_cents == null ? null : num(l.rate_cents) })),
    kinds: new Map(members.map(m => [str(m.id), (str(m.engagement) || 'unset') as PayKind])),
    receipts: files.filter(f => (names.get(str(f.project_id)) ?? '').startsWith('ДЕМО') === getDemoMode()).map(f => ({ ...(f as unknown as Receipt), projectName: names.get(str(f.project_id)) ?? '—', memberName: people.get(str(f.member_id)) ?? null })).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }
}

export const confirmed = (list: Receipt[]): ReportReceipt[] => list.filter(r => r.confirmed && r.amount_cents !== null).map(r => ({ projectId: r.project_id, amountCents: r.amount_cents ?? 0, date: r.receipt_date ?? r.created_at.slice(0, 10) }))

export function ReportsWorkspace({ client, tenantId, language, onOpenProject }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }))
  const [data, setData] = useState<Data | null>(null), [failed, setFailed] = useState(false), [revision, setRevision] = useState(0)
  const [periodKey, setPeriodKey] = useState<string>('all')

  useEffect(() => {
    let live = true
    loadReportData(client, tenantId).then(v => { if (live) { setData(v); setFailed(false) } }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [client, tenantId, revision])

  const period: ReportPeriod = periodKey === 'all' ? 'all' : { month: periodKey }
  const months = useMemo(() => data ? reportMonths(data.invoices, data.logs, today) : [today.slice(0, 7)], [data, today])
  const report = useMemo(() => data ? buildReport(data.projects, data.invoices, data.logs, data.kinds, periodKey === 'all' ? 'all' : { month: periodKey }, confirmed(data.receipts), getDemoMode()) : null, [data, periodKey])
  const monthLabel = (m: string) => new Intl.DateTimeFormat(ua ? 'uk-UA' : 'cs-CZ', { month: 'long', year: 'numeric' }).format(new Date(m + '-15T12:00:00Z'))
  const all = period === 'all', t = report?.total
  const pct = (v: number | null) => v === null ? '—' : v.toLocaleString(ua ? 'uk-UA' : 'cs-CZ') + ' %'

  function exportCsv() {
    if (!report) return
    const blob = new Blob([reportCsv(report, period, ua)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `report-${all ? 'all' : periodKey}.csv`
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return <div className="content inv-page rep-page">
    <header className="home-head"><div><p className="home-eyebrow">{L('Прибуток по об’єктах · ДЕМО не входить', 'Zisk podle staveb · DEMO se nepočítá')}</p><h1>{L('Звітність', 'Výkazy')}</h1></div>
      <div className="home-head-actions">
        <select className="rep-period" aria-label={L('Період', 'Období')} value={periodKey} onChange={e => setPeriodKey(e.target.value)}>
          <option value="all">{L('Увесь час', 'Celé období')}</option>{months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <button type="button" className="home-btn primary" disabled={!report || !report.rows.length} onClick={exportCsv}>{L('Excel для бухгалтера', 'Excel pro účetní')}</button>
      </div></header>

    <section className="home-kpis inv-kpis" aria-label={L('Підсумки', 'Souhrn')}>
      <article><span>{all ? L('Договори', 'Smlouvy') : L('Виставлено за місяць', 'Vystaveno za měsíc')}</span><strong>{t ? crowns(all ? t.contractCents : t.invoicedCents) : '—'}</strong><small>{t ? L('отримано ', 'přijato ') + crowns(t.paidCents) : ''}</small></article>
      <article><span>{L('Праця', 'Práce')}</span><strong>{t ? crowns(t.laborCents) : '—'}</strong><small>{t ? L(`${t.hours.toLocaleString('uk-UA')} год · з внесками`, `${t.hours.toLocaleString('cs-CZ')} h · s odvody`) : ''}</small></article>
      <article><span>{L('Свої витрати', 'Vlastní náklady')}</span><strong>{t ? crowns(t.ownCostsCents) : '—'}</strong><small>{all ? L('матеріали, транспорт, інше', 'materiál, doprava, ostatní') : L('за підтвердженими чеками', 'podle potvrzených účtenek')}</small></article>
      <article className={t && t.profitCents < 0 ? 'alert' : ''}><span>{L('Прибуток', 'Zisk')}</span><strong>{t ? crowns(t.profitCents) : '—'}</strong><small>{t ? L('маржа ', 'marže ') + pct(t.marginPct) : ''}</small></article>
    </section>

    <section className="home-panel inv-panel">
      <p className="rep-lead">{all ? L('Увесь час: договір мінус уся праця з табеля (з внесками за HPP) мінус свої витрати — з кошторису або за чеками, якщо чеків більше. Це те, що об’єкт залишить вам.', 'Celé období: smlouva minus veškerá práce z docházky (s odvody za HPP) minus vlastní náklady — z rozpočtu, nebo podle účtenek, jsou-li vyšší. To vám stavba nechá.')
        : L('Місяць: виставлено за місяць мінус праця за місяць мінус підтверджені чеки за місяць.', 'Měsíc: vystaveno za měsíc minus práce za měsíc minus potvrzené účtenky za měsíc.')}</p>
      {t && t.noRateHours > 0 && <p className="bill-msg err">{L(`Без ставки ${t.noRateHours} год — вкажіть ставку працівникам у «Бригаді», інакше праця занижена.`, `Bez sazby ${t.noRateHours} h — doplňte sazbu v «Týmu», jinak je práce podhodnocená.`)}</p>}
      {report && report.losing.length > 0 && <p className="bill-msg err">{L('У мінусі: ', 'Ve ztrátě: ') + report.losing.join(', ')}</p>}
      {report && report.unbilled.length > 0 && <p className="bill-msg rep-warn">{L('Робота є, фактури за місяць ще немає: ', 'Práce proběhla, faktura za měsíc chybí: ') + report.unbilled.join(', ') + L(' — виставте її у «Фінансах».', ' — vystavte ji ve «Financích».')}</p>}
      {failed && <p className="bill-empty" role="alert">{L('Не вдалося завантажити звіт.', 'Výkaz se nepodařilo načíst.')} <button type="button" className="home-link" onClick={() => setRevision(v => v + 1)}>{L('Спробувати ще', 'Zkusit znovu')}</button></p>}
      {!data && !failed && <p className="bill-empty" role="status">{L('Рахуємо…', 'Počítáme…')}</p>}
      {report && report.rows.length === 0 && <p className="bill-empty">{all ? L('Поки нема чого рахувати: потрібен об’єкт із ціною договору або години в табелі.', 'Zatím není co počítat: je potřeba stavba s cenou nebo hodiny v docházce.') : L('За цей місяць немає ні годин, ні фактур.', 'Za tento měsíc nejsou hodiny ani faktury.')}</p>}
      {report && report.rows.length > 0 && <ul className="inv-list">{report.rows.map(r => <li key={r.id} className={'rep-row' + (report.losing.includes(r.name) ? ' loss' : report.unbilled.includes(r.name) ? ' unbilled' : '')}>
        <div className="inv-what"><button type="button" className="home-link inv-project" onClick={() => onOpenProject(r.id)}>{r.name}</button><small>{r.customer || L('клієнт не вказаний', 'zákazník neuveden')}</small></div>
        <dl className="rep-nums">
          <div><dt>{all ? L('Договір', 'Smlouva') : L('Виставлено', 'Vystaveno')}</dt><dd>{crowns(all ? r.contractCents : r.invoicedCents)}</dd></div>
          <div><dt>{L('Праця', 'Práce')}</dt><dd>{crowns(r.laborCents)}<small>{r.hours} {L('год', 'h')}</small></dd></div>
          <div><dt>{all ? L('Свої витрати', 'Náklady') : L('Чеки', 'Účtenky')}</dt><dd>{crowns(r.ownCostsCents)}</dd></div>
          <div><dt>{L('Отримано', 'Přijato')}</dt><dd>{crowns(r.paidCents)}</dd></div>
          <div className="rep-profit"><dt>{L('Прибуток', 'Zisk')}</dt><dd>{crowns(r.profitCents)}<small>{pct(r.marginPct)}</small></dd></div>
        </dl>
      </li>)}</ul>}
    </section>
    {data && <ReceiptsPanel client={client} language={language} receipts={data.receipts} month={all ? null : periodKey} onChanged={() => setRevision(v => v + 1)} />}
  </div>
}
