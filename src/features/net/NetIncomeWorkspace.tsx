/* NET-01: «Чистий дохід» — one page where the owner sees, line by line, how the money of the month (or of all time)
   turns into what is left for him: revenue → materials → crew → subcontractors → addenda → fixed costs → tax → net.
   Per object too. Numbers come from src/domain/netIncome.ts on top of the «Звітність» report, so both always agree. */
import { useEffect, useMemo, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { buildReport, reportMonths, type ReportPeriod } from '../../domain/reports'
import { buildNet, DEFAULT_TAX, GAP_TEXT, type FinanceSettings, type NetAddendum, type NetSub, type Overhead } from '../../domain/netIncome'
import { crowns } from '../../domain/portfolio'
import { confirmed, loadReportData } from '../reports/ReportsWorkspace'
import { getDemoMode } from '../../app/demoMode'
import '../invoices/invoices.css'
import '../reports/reports.css'
import './net.css'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
type Props = { client: Client; tenantId: string; language: 'ua' | 'cz'; onOpenProject: (id: string) => void }
type Extra = { subs: NetSub[]; addenda: NetAddendum[]; settings: FinanceSettings; vatPayer: boolean }
const str = (v: unknown) => typeof v === 'string' ? v : ''
const num = (v: unknown) => Number(v) || 0
async function rows(q: PromiseLike<{ data: unknown; error: unknown }>) { const r = await q; return r.error ? [] : (r.data ?? []) as Row[] }
const EMPTY: FinanceSettings = { legalForm: 'unknown', taxPct: null, overheads: [] }

export function NetIncomeWorkspace({ client, tenantId, language, onOpenProject }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }))
  const [data, setData] = useState<Awaited<ReturnType<typeof loadReportData>> | null>(null), [extra, setExtra] = useState<Extra | null>(null)
  const [periodKey, setPeriodKey] = useState(() => today.slice(0, 7)), [revision, setRevision] = useState(0), [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState<FinanceSettings | null>(null), [saving, setSaving] = useState(false), [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    const from = (t: string) => client.from(t)
    Promise.all([loadReportData(client, tenantId),
      rows(from('subcontracts').select('id,project_id,member_id,price_cents,status').eq('tenant_id', tenantId)),
      rows(from('subcontract_invoices').select('subcontract_id,amount_cents,issued_on,status').eq('tenant_id', tenantId)),
      rows(from('estimate_addenda').select('project_id,number,customer_cents,cost_cents,sub_cents,status,approved_at,invoice_id').eq('tenant_id', tenantId)),
      rows(from('tenant_finance_settings').select('legal_form,tax_pct,overheads').eq('tenant_id', tenantId)),
      rows(from('tenant_company_profiles').select('vat_status').eq('tenant_id', tenantId)),
    ]).then(([rep, s, si, a, fs, cp]) => {
      if (!live) return
      const f = fs[0]
      setData(rep); setFailed(false)
      setExtra({
        subs: s.map(x => ({ projectId: str(x.project_id), memberId: str(x.member_id), priceCents: num(x.price_cents), status: str(x.status),
          invoices: si.filter(i => i.subcontract_id === x.id).map(i => ({ amountCents: num(i.amount_cents), issuedOn: str(i.issued_on) || null, status: str(i.status) })) })),
        addenda: a.map(x => ({ projectId: str(x.project_id), customerCents: num(x.customer_cents), costCents: num(x.cost_cents), subCents: num(x.sub_cents), status: str(x.status),
          approvedAt: str(x.approved_at) || null, invoiced: !!x.invoice_id, code: 'D' + num(x.number) })),
        settings: f ? { legalForm: (str(f.legal_form) || 'unknown') as FinanceSettings['legalForm'], taxPct: f.tax_pct == null ? null : num(f.tax_pct), overheads: Array.isArray(f.overheads) ? f.overheads as Overhead[] : [] } : EMPTY,
        vatPayer: str(cp[0]?.vat_status) === 'PAYER',
      })
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [client, tenantId, revision])

  const period: ReportPeriod = periodKey === 'all' ? 'all' : { month: periodKey }
  const months = useMemo(() => data ? reportMonths(data.invoices, data.logs, today) : [today.slice(0, 7)], [data, today])
  const net = useMemo(() => {
    if (!data || !extra) return null
    const report = buildReport(data.projects, data.invoices, data.logs, data.kinds, period, confirmed(data.receipts), getDemoMode())
    /* a subcontractor's own hours (if any) are paid by his contract — do not count them as crew labor too */
    const subKey = new Set(extra.subs.filter(s => s.status !== 'cancelled').map(s => s.projectId + ':' + s.memberId)), subLabor = new Map<string, number>()
    for (const l of data.logs) if (l.projectId && subKey.has(l.projectId + ':' + l.memberId) && l.rateCents && (period === 'all' || l.workDate.slice(0, 7) === periodKey)) subLabor.set(l.projectId, (subLabor.get(l.projectId) ?? 0) + Math.round(l.hours * l.rateCents))
    const first = months.length ? months[months.length - 1] : null
    return buildNet(report.rows, extra.subs, extra.addenda, extra.settings, period, { today, firstMonth: first, noRateHours: report.total.noRateHours, vatPayer: extra.vatPayer, subLaborCents: subLabor })
  }, [data, extra, periodKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const monthLabel = (m: string) => new Intl.DateTimeFormat(ua ? 'uk-UA' : 'cs-CZ', { month: 'long', year: 'numeric' }).format(new Date(m + '-15T12:00:00Z'))
  const t = net?.total, all = period === 'all'

  async function saveSettings() {
    if (!draft) return
    setSaving(true); setMsg(null)
    const w = client.from('tenant_finance_settings') as unknown as { upsert: (v: Row, o: { onConflict: string }) => PromiseLike<{ error: unknown }> }
    const r = await w.upsert({ tenant_id: tenantId, legal_form: draft.legalForm, tax_pct: draft.taxPct, overheads: draft.overheads.filter(o => o.title.trim() && o.cents > 0), updated_at: new Date().toISOString() }, { onConflict: 'tenant_id' })
    setSaving(false)
    if (r.error) return setMsg(L('Не вдалося зберегти', 'Nepodařilo se uložit'))
    setDraft(null); setRevision(v => v + 1)
  }
  const line = (label: string, cents: number, hint: string, sign: '+' | '−' | '=', strong = false) =>
    <li className={'net-line' + (strong ? ' strong' : '') + (sign === '=' && cents < 0 ? ' loss' : '')}><span>{sign} {label}<small>{hint}</small></span><b>{crowns(cents)}</b></li>

  return <div className="content inv-page rep-page net-page">
    <header className="home-head"><div><p className="home-eyebrow">{L('Скільки лишається вам · ДЕМО не входить', 'Kolik zbývá vám · DEMO se nepočítá')}</p><h1>{L('Чистий дохід', 'Čistý zisk')}</h1></div>
      <div className="home-head-actions"><select className="rep-period" aria-label={L('Період', 'Období')} value={periodKey} onChange={e => setPeriodKey(e.target.value)}>
        {!months.includes(today.slice(0, 7)) && <option value={today.slice(0, 7)}>{monthLabel(today.slice(0, 7))}</option>}
        {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}<option value="all">{L('Увесь час', 'Celé období')}</option></select></div></header>

    {failed && <p className="bill-empty" role="alert">{L('Не вдалося завантажити.', 'Nepodařilo se načíst.')} <button type="button" className="home-link" onClick={() => setRevision(v => v + 1)}>{L('Ще раз', 'Znovu')}</button></p>}
    {!net && !failed && <p className="bill-empty" role="status">{L('Рахуємо…', 'Počítáme…')}</p>}
    {t && <section className="home-panel inv-panel net-flow" aria-label={L('Як рахується', 'Jak se počítá')}>
      <ol className="net-lines">
        {line(all ? L('Договори з додатками', 'Smlouvy s dodatky') : L('Виставлено замовникам', 'Vyfakturováno zákazníkům'), t.revenueCents, all ? L('ціна договорів + погоджені D-додатки', 'ceny smluv + schválené dodatky') : L('рахунки, виставлені за місяць', 'faktury vystavené v měsíci'), '+')}
        {line(L('Матеріали й свої витрати', 'Materiál a vlastní náklady'), -t.materialsCents, all ? L('з кошторисів або підтверджених чеків — що більше', 'z rozpočtů nebo potvrzených účtenek — co je víc') : L('підтверджені чеки місяця', 'potvrzené účtenky měsíce'), '−')}
        {line(L('Бригада', 'Parta'), -t.crewCents, L('години з табеля × ставка, з внесками за HPP', 'hodiny × sazba, s odvody u HPP'), '−')}
        {line(L('Підрядники (OSVČ)', 'Zhotovitelé (OSVČ)'), -t.subsCents, all ? L('ціни підписаних підрядів', 'ceny podepsaných subdodávek') : L('їхні фактури за місяць', 'jejich faktury v měsíci'), '−')}
        {line(L('Матеріал додатків', 'Materiál dodatků'), -t.addendaCostCents, L('ваші витрати в погоджених D-додатках', 'vaše náklady ve schválených dodatcích'), '−')}
        {line(L('Прибуток об’єктів', 'Zisk staveb'), t.objectsProfitCents, L('сума по всіх об’єктах нижче', 'součet staveb níže'), '=', true)}
        {line(L('Постійні витрати фірми', 'Fixní náklady firmy'), -t.overheadsCents, net!.months > 1 ? L(`${net!.months} міс. × ваш список`, `${net!.months} měs. × váš seznam`) : L('ваш список на місяць', 'váš měsíční seznam'), '−')}
        {line(L('Прибуток до податку', 'Zisk před zdaněním'), t.beforeTaxCents, '', '=', true)}
        {line(L('Податок з прибутку', 'Daň z příjmů'), -t.taxCents, t.taxPct === null ? L('не враховано — оберіть форму фірми', 'nezapočteno — vyberte formu firmy') : L(`${t.taxPct} %, орієнтовно — точну суму рахує бухгалтер`, `${t.taxPct} %, orientačně — přesně spočítá účetní`), '−')}
      </ol>
      <p className={'net-result' + (t.netCents < 0 ? ' loss' : '')}><span>{L('Чистий дохід', 'Čistý zisk')}</span><strong>{crowns(t.netCents)}</strong></p>
      {net!.losing.length > 0 && <p className="bill-msg err">{L('У мінусі: ', 'Ve ztrátě: ') + net!.losing.join(', ')}</p>}
    </section>}

    {net && net.gaps.length > 0 && <section className="home-panel inv-panel"><h2 className="net-h">{L('Щоб число було точним на 100 %', 'Aby číslo bylo přesné na 100 %')}</h2>
      <ul className="net-gaps">{net.gaps.map(g => <li key={g}>{GAP_TEXT[g][ua ? 0 : 1]}</li>)}</ul></section>}

    {net && net.rows.length > 0 && <section className="home-panel inv-panel"><h2 className="net-h">{L('По об’єктах', 'Podle staveb')}</h2>
      <ul className="net-objects grid-auto">{net.rows.map(r => <li key={r.id} className={r.profitCents < 0 ? 'loss' : ''}>
        <button type="button" className="home-link inv-project" onClick={() => onOpenProject(r.id)}>{r.name}</button>
        <dl>
          <div><dt>{L('Дохід', 'Příjem')}</dt><dd>{crowns(r.revenueCents)}</dd></div>
          <div><dt>{L('Матеріали', 'Materiál')}</dt><dd>−{crowns(r.materialsCents)}</dd></div>
          <div><dt>{L('Бригада', 'Parta')}</dt><dd>−{crowns(r.crewCents)}</dd></div>
          <div><dt>{L('Підрядники', 'Zhotovitelé')}</dt><dd>−{crowns(r.subsCents)}</dd></div>
          {r.addendaCostCents > 0 && <div><dt>{L('Додатки', 'Dodatky')}</dt><dd>−{crowns(r.addendaCostCents)}</dd></div>}
          <div className="net-obj-profit"><dt>{L('Прибуток', 'Zisk')}</dt><dd>{crowns(r.profitCents)}<small>{r.marginPct === null ? '' : ` · ${r.marginPct.toLocaleString('cs-CZ')} %`}</small></dd></div>
        </dl></li>)}</ul></section>}

    {extra && <section className="home-panel inv-panel"><h2 className="net-h">{L('Фірма: податок і постійні витрати', 'Firma: daň a fixní náklady')}</h2>
      {!draft ? <><p className="rep-lead">{extra.settings.legalForm === 'unknown' ? L('Форма фірми не обрана.', 'Forma firmy nevybrána.') : (extra.settings.legalForm === 'sro' ? 's.r.o.' : 'OSVČ') + ' · ' + L('податок', 'daň') + ' ' + (extra.settings.taxPct ?? DEFAULT_TAX[extra.settings.legalForm]) + ' %'}
        {' · '}{L('постійні витрати', 'fixní náklady')}: {crowns(extra.settings.overheads.reduce((s, o) => s + o.cents, 0))} / {L('міс.', 'měs.')}</p>
        <button type="button" className="home-btn" onClick={() => setDraft({ ...extra.settings, overheads: extra.settings.overheads.length ? extra.settings.overheads : [{ title: L('Бухгалтер', 'Účetní'), cents: 0 }, { title: L('Телефон і інтернет', 'Telefon a internet'), cents: 0 }, { title: L('Авто й пальне', 'Auto a palivo'), cents: 0 }, { title: L('Страхування відповідальності', 'Pojištění odpovědnosti'), cents: 0 }] })}>{L('Змінити', 'Upravit')}</button></>
        : <div className="net-settings">
          <label>{L('Форма фірми', 'Forma firmy')}<select value={draft.legalForm} onChange={e => setDraft({ ...draft, legalForm: e.target.value as FinanceSettings['legalForm'], taxPct: null })}>
            <option value="unknown">{L('не знаю', 'nevím')}</option><option value="sro">s.r.o. (21 %)</option><option value="osvc">OSVČ (15 %)</option></select></label>
          <label>{L('Ставка податку, % (якщо інша)', 'Sazba daně, % (pokud jiná)')}<input inputMode="decimal" value={draft.taxPct ?? ''} placeholder={String(DEFAULT_TAX[draft.legalForm] ?? '')} onChange={e => setDraft({ ...draft, taxPct: e.target.value === '' ? null : Number(e.target.value.replace(',', '.')) })} /></label>
          <p className="rep-lead">{L('OSVČ: 15 % — спрощено; страхові внески й paušální výdaje тут не враховані — уточніть у бухгалтера.', 'OSVČ: 15 % zjednodušeně; pojistné a paušální výdaje nejsou zahrnuty — ověřte s účetní.')}</p>
          {draft.overheads.map((o, i) => <div key={i} className="net-ovh"><input aria-label={L('Витрата', 'Náklad')} value={o.title} onChange={e => setDraft({ ...draft, overheads: draft.overheads.map((x, j) => j === i ? { ...x, title: e.target.value } : x) })} />
            <input inputMode="decimal" aria-label={L('Kč на місяць', 'Kč měsíčně')} value={o.cents ? String(o.cents / 100) : ''} placeholder={L('Kč / міс.', 'Kč / měs.')} onChange={e => setDraft({ ...draft, overheads: draft.overheads.map((x, j) => j === i ? { ...x, cents: Math.round(Number(e.target.value.replace(',', '.')) * 100) || 0 } : x) })} />
            <button type="button" className="home-link" aria-label={L('Прибрати', 'Odebrat')} onClick={() => setDraft({ ...draft, overheads: draft.overheads.filter((_, j) => j !== i) })}>×</button></div>)}
          <button type="button" className="home-link" onClick={() => setDraft({ ...draft, overheads: [...draft.overheads, { title: '', cents: 0 }] })}>{L('+ витрата', '+ náklad')}</button>
          <div className="net-btns"><button type="button" className="home-btn primary" disabled={saving} onClick={() => void saveSettings()}>{L('Зберегти', 'Uložit')}</button><button type="button" className="home-btn" onClick={() => setDraft(null)}>{L('Скасувати', 'Zrušit')}</button></div>
          {msg && <p className="bill-msg err" role="alert">{msg}</p>}
        </div>}
    </section>}
  </div>
}
