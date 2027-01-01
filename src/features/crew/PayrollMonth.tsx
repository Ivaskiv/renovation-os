/* Payroll month screen (P11b): hours of the month from the schedule, corrected by the owner, one pay line per
   person, then Checked (frozen) → Paid, and a CSV for the accountant. A preliminary calculation: files nothing. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { ENGAGEMENTS, ENGAGEMENT_LABEL, type Engagement } from '../../domain/crew'
import { PAY_WARNING_LABEL, compareForms } from '../../domain/payroll'
import { accountantCsv, monthActions, monthEnd, monthStart, monthsWithData, payLines, planToWorklogs, splitIdle, shiftMonth, snapshotOf, totals, type MonthStatus, type PayMember, type Payout, type Worklog } from '../../domain/payrollMonth'
import { crowns } from '../../domain/portfolio'
import { pragueToday } from '../../app/home/useHomeFacts'
import { DEFAULT_TRAVEL_POLICY, TRAVEL_BLOCK_LABEL, parseTravelPolicy, type TravelPolicy } from '../../domain/travel'
import { TravelSettings } from './TravelSettings'
import { QuickMember } from './QuickMember'
import { TimesheetImport } from './TimesheetImport'
import { DEMO_MEMBERS, DEMO_PROJECTS, demoMonth } from '../../domain/payrollDemo'
import { getDemoMode, inMode } from '../../app/demoMode'
import { PayDialog, type PayTarget } from '../finance/PayDialog'

type Client = ReturnType<typeof createClient>
type Done = PromiseLike<{ error: { message: string } | null }>
type Writable = { insert: (rows: object[]) => Done; upsert: (row: object, opts: { onConflict: string }) => Done; update: (patch: object) => { eq: (c: string, v: string) => Done }; delete: () => { eq: (c: string, v: string) => Done } }
type Props = { client: Client; tenantId: string; language: 'ua' | 'cz' }
type State = { months: string[]; payouts: Payout[]; members: PayMember[]; projects: Map<string, string>; logs: Worklog[]; plan: { member_id: string; project_id: string; work_date: string }[]; status: MonthStatus; version: number; policy: TravelPolicy; policyStored: boolean }

const MONTHS_UA = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень']
const MONTHS_CZ = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec']
const kc = (n: number | null) => n === null ? '—' : crowns(n * 100)

export function PayrollMonth({ client, tenantId, language }: Props) {
  const ua = language === 'ua'
  const [today] = useState(() => pragueToday(new Date()))
  const [month, setMonth] = useState(() => monthStart(today))
  const [state, setState] = useState<State | null>(null)
  const [load, setLoad] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [demoHidden, setDemoHidden] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [demo, setDemo] = useState(false)
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision(r => r + 1), [])
  /* PAY-01: «💸 Аванс» — amount → a payout row of this month → the pay dialog (QR or cash) */
  const [adv, setAdv] = useState<{ member: string; amount: string } | null>(null), [pay, setPay] = useState<PayTarget | null>(null)
  async function startAdvance(m: PayMember) {
    const cents = Math.round(Number(String(adv?.amount ?? '').replace(/\s/g, '').replace(',', '.')) * 100)
    if (!(cents > 0)) return setMessage(ua ? 'Вкажіть суму авансу' : 'Zadejte částku zálohy')
    setBusy(true)
    try {
      const w = client.from('crew_payouts') as unknown as { insert: (v: object) => { select: (c: string) => PromiseLike<{ data: { id: string }[] | null; error: { message: string } | null }> } }
      const r = await w.insert({ tenant_id: tenantId, member_id: m.id, month, kind: 'advance', amount_cents: cents, note: 'Záloha' }).select('id')
      if (r.error || !r.data?.[0]) throw new Error(r.error?.message ?? 'insert')
      const b = await client.from('crew_members').select('bank_account').eq('id', m.id).maybeSingle()
      setPay({ payoutId: r.data[0].id, memberId: m.id, memberName: m.name, bankAccount: ((b.data ?? {}) as { bank_account?: string | null }).bank_account ?? null, amountCents: cents, what: 'Záloha na mzdu ' + month.slice(5, 7) + '/' + month.slice(0, 4) })
      setAdv(null)
    } catch (e) { setMessage((ua ? 'Не вдалося: ' : 'Nepodařilo se: ') + String((e as Error).message)) } finally { setBusy(false) }
  }

  useEffect(() => {
    let current = true
    const end = monthEnd(month)
    void Promise.all([
      client.from('crew_members').select('id,name,engagement,tax_declaration,hourly_rate_cents,active').eq('tenant_id', tenantId).order('name'),
      client.from('projects').select('id,name').eq('tenant_id', tenantId),
      client.from('crew_worklogs').select('id,member_id,project_id,work_date,hours,rate_cents,source').eq('tenant_id', tenantId).gte('work_date', month).lte('work_date', end),
      client.from('crew_assignments').select('member_id,project_id,work_date').eq('tenant_id', tenantId).gte('work_date', month).lte('work_date', end),
      client.from('payroll_months').select('status,version').eq('tenant_id', tenantId).eq('month', month).maybeSingle(),
      client.from('tenant_payroll_settings').select('travel').eq('tenant_id', tenantId).maybeSingle(),
      client.from('crew_payouts').select('member_id,month,kind,amount_cents,paid_on,source').eq('tenant_id', tenantId).eq('month', month),
      client.from('crew_worklogs').select('work_date').eq('tenant_id', tenantId).gte('work_date', shiftMonth(monthStart(today), -18)).limit(5000),
      client.from('crew_payouts').select('month').eq('tenant_id', tenantId).limit(2000),
    ]).then(([m, p, w, a, pm, ts, po, wd, pd]) => {
      if (!current) return
      if (m.error || w.error || pm.error) { setLoad(w.error?.code === '42P01' || m.error?.code === '42703' || pm.error?.code === '42P01' ? 'missing' : 'error'); return }
      const row = pm.data as { status: MonthStatus; version: number } | null
      /* Payroll of the current mode only: real payroll never contains ДЕМО people, objects or hours (and the other way round). */
      const demo = getDemoMode()
      const allMembers = (m.data ?? []) as PayMember[], allProjects = (p.data ?? []) as { id: string; name: string }[]
      const demoMembers = new Set(allMembers.filter(x => !inMode(x.name, demo)).map(x => x.id)), demoProjects = new Set(allProjects.filter(x => !inMode(x.name, demo)).map(x => x.id))
      const realWork = <T extends { member_id: string; project_id: string | null }>(x: T) => !demoMembers.has(x.member_id) && !(x.project_id && demoProjects.has(x.project_id))
      setDemoHidden(0)
      setState({ members: allMembers.filter(x => !demoMembers.has(x.id)), projects: new Map(allProjects.filter(x => !demoProjects.has(x.id)).map(x => [x.id, x.name])),
        logs: ((w.data ?? []) as Worklog[]).filter(realWork), plan: ((a.data ?? []) as State['plan']).filter(realWork), status: row?.status ?? 'draft', version: row?.version ?? 1,
        months: monthsWithData(((wd.data ?? []) as { work_date: string }[]).map(x => x.work_date), ((pd.data ?? []) as { month: string }[]).map(x => x.month)),
        payouts: po.error ? [] : (po.data ?? []) as Payout[], policy: ts.error ? DEFAULT_TRAVEL_POLICY : parseTravelPolicy((ts.data as { travel?: unknown } | null)?.travel), policyStored: !ts.error })
      setLoad('ready')
    }).catch(() => { if (current) setLoad('error') })
    return () => { current = false }
  }, [client, tenantId, month, revision, today])

  const view = useMemo(() => state && demo ? { ...state, payouts: [], members: DEMO_MEMBERS, logs: demoMonth(month, today), projects: new Map(DEMO_PROJECTS), status: 'draft' as MonthStatus, version: 1 } : state, [state, demo, month, today])
  const lines = useMemo(() => view ? payLines(month, view.members, view.logs, view.policy, view.payouts) : [], [view, month])
  const sum = totals(lines)
  const actions = state && !demo ? monthActions(state.status) : []
  const toAdd = state ? planToWorklogs(month, today, state.plan, state.logs) : []

  const write = (name: 'crew_worklogs' | 'payroll_months' | 'tenant_payroll_settings' | 'crew_members') => client.from(name) as unknown as Writable
  async function run(job: () => Done, done: string) {
    setBusy(true); setMessage(null)
    try { const { error } = await job(); setMessage(error ? (ua ? 'Не вдалося: ' : 'Nepodařilo se: ') + error.message : done); if (!error) reload() }
    catch { setMessage(ua ? 'Немає з’єднання. Спробуйте ще раз.' : 'Bez připojení. Zkuste to znovu.') } finally { setBusy(false) }
  }
  const fill = () => void run(() => write('crew_worklogs').insert(toAdd.map(l => ({ ...l, tenant_id: tenantId }))), ua ? `Додано днів із графіка: ${toAdd.length}` : `Přidáno dní z rozvrhu: ${toAdd.length}`)
  const setHours = (log: Worklog, value: string) => {
    const hours = Number(value.replace(',', '.'))
    if (!log.id) return
    if (value.trim() === '' || hours === 0) return void run(() => write('crew_worklogs').delete().eq('id', log.id!), ua ? 'День прибрано' : 'Den odebrán')
    if (!(hours > 0 && hours <= 24)) { setMessage(ua ? 'Години: від 0,5 до 24' : 'Hodiny: 0,5 až 24'); return }
    void run(() => write('crew_worklogs').update({ hours, source: 'owner' }).eq('id', log.id!), ua ? 'Години збережено' : 'Hodiny uloženy')
  }
  const setStatus = (status: MonthStatus) => {
    if (!state) return
    const snapshot = status === 'checked' ? snapshotOf(month, state.version, lines) : undefined
    void run(() => write('payroll_months').upsert({ tenant_id: tenantId, month, status, ...(snapshot ? { snapshot } : {}) }, { onConflict: 'tenant_id,month' }),
      status === 'checked' ? (ua ? 'Місяць перевірено й закрито' : 'Měsíc zkontrolován a uzamčen') : status === 'paid' ? (ua ? 'Позначено як виплачено' : 'Označeno jako vyplaceno') : (ua ? 'Місяць відкрито знову (нова версія)' : 'Měsíc znovu otevřen (nová verze)'))
  }
  const savePolicy = (travel: TravelPolicy) => void run(() => write('tenant_payroll_settings').upsert({ tenant_id: tenantId, travel }, { onConflict: 'tenant_id' }), ua ? 'Правила відряджень збережено' : 'Pravidla cest uložena')
  const setForm = (id: string, engagement: Engagement) => void run(() => write('crew_members').update({ engagement }).eq('id', id), ua ? 'Форму роботи збережено' : 'Forma práce uložena')
  const addFirst = (m: { name: string; phone: string | null; hourly_rate_cents: number | null; engagement: string }) =>
    void run(() => write('crew_members').insert([{ tenant_id: tenantId, ...m }]).then(r => { if (!r.error) { setAdding(false); setDemo(false) } return r }), ua ? `${m.name} додано. Поставте його в графік — і години з’являться тут.` : `${m.name} přidán.`)
  const download = () => {
    if (!state) return
    const blob = new Blob(['\ufeff' + accountantCsv(month, state.version, lines)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `mzdy-${month.slice(0, 7)}-v${state.version}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  const label = (ua ? MONTHS_UA : MONTHS_CZ)[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4)
  const statusLabel: Record<MonthStatus, string> = ua ? { draft: 'Чернетка', checked: 'Перевірено · закрито', paid: 'Виплачено' } : { draft: 'Koncept', checked: 'Zkontrolováno · uzamčeno', paid: 'Vyplaceno' }
  return <section className="pay-month" aria-labelledby="pay-title">
    <div className="pay-head">
      <h3 id="pay-title">{ua ? 'Зарплати' : 'Mzdy'} · {label}</h3>
      <div className="crew-week-controls"><button type="button" onClick={() => setMonth(m => shiftMonth(m, -1))} aria-label={ua ? 'Попередній місяць' : 'Předchozí měsíc'}>‹</button>
        <button type="button" disabled={month >= monthStart(today)} onClick={() => setMonth(m => shiftMonth(m, 1))} aria-label={ua ? 'Наступний місяць' : 'Další měsíc'}>›</button>
        {state && <span className={'pay-status ' + state.status}>{statusLabel[state.status]}{state.version > 1 ? ` · v${state.version}` : ''}</span>}</div>
    </div>
    {state && state.months.length > 0 && !demo && <nav className="pay-months" aria-label={ua ? 'Місяці з годинами' : 'Měsíce s hodinami'}>{state.months.slice(0, 12).map(m => <button key={m} type="button" className={m === month ? 'on' : ''} aria-current={m === month ? 'true' : undefined} onClick={() => setMonth(m)}>{(ua ? MONTHS_UA : MONTHS_CZ)[Number(m.slice(5, 7)) - 1]}{m.slice(0, 4) !== today.slice(0, 4) ? ' ' + m.slice(0, 4) : ''}</button>)}</nav>}
    <p className="pay-note">{ua ? 'Попередній розрахунок за ставками року. Звітів не подає — підсумки звіряє бухгалтер.' : 'Předběžný výpočet podle sazeb roku. Nic nepodává — výsledky ověří účetní.'}</p>
    {demoHidden > 0 && <p className="pay-note">{ua ? `ДЕМО-працівники (${demoHidden}) і ДЕМО-об’єкт у зарплати не входять.` : `DEMO pracovníci (${demoHidden}) a DEMO stavba se do mezd nepočítají.`}</p>}
    {load === 'loading' && <p role="status">{ua ? 'Завантаження…' : 'Načítání…'}</p>}
    {load === 'missing' && <p className="crew-notice" role="status">{ua ? 'Облік годин ще не увімкнено в базі. Після оновлення бази тут з’являться зарплати.' : 'Evidence hodin zatím není v databázi zapnutá.'}</p>}
    {load === 'error' && <p role="alert">{ua ? 'Не вдалося завантажити зарплати.' : 'Mzdy se nepodařilo načíst.'}</p>}
    {load === 'ready' && state && <>
      {demo && <div className="crew-notice pay-demo" role="status"><b>{ua ? 'Це приклад — нічого не зберігається.' : 'Toto je ukázka — nic se neukládá.'}</b> {ua ? 'Так виглядатиме місяць, коли в бригаді є люди і вони стоять у графіку. Натисніть на людину, щоб побачити дні й утримання.' : 'Takto bude vypadat měsíc s lidmi v rozvrhu.'}
        <span className="pay-actions"><button type="button" className="home-btn primary" onClick={() => { setDemo(false); setAdding(true) }}>{ua ? 'Додати свого працівника' : 'Přidat pracovníka'}</button><button type="button" className="home-btn" onClick={() => setDemo(false)}>{ua ? 'Закрити приклад' : 'Zavřít ukázku'}</button></span></div>}
      {(lines.length > 0 || demo) && <><div className="home-kpis pay-kpis">
        <article><span>{ua ? 'Години' : 'Hodiny'}</span><strong>{sum.hours.toLocaleString('cs-CZ')}</strong></article>
        <article><span>{ua ? 'Брутто' : 'Hrubé'}</span><strong>{kc(sum.gross)}</strong></article>
        <article><span>{ua ? 'На руки' : 'Na ruku'}</span><strong>{sum.unset && sum.unset === lines.filter(l => l.hours > 0).length ? '—' : kc(Math.round(sum.net))}</strong><small>{sum.unset ? (ua ? `оберіть форму роботи: ${sum.unset} ${sum.unset === 1 ? 'людина' : 'людей'}` : `vyberte formu práce: ${sum.unset}`) : (ua ? 'без OSVČ і фушки' : 'bez OSVČ a fušek')}</small></article>
        <article><span>{ua ? 'Коштує фірмі' : 'Náklad firmy'}</span><strong>{kc(Math.round(sum.employerCost))}</strong>{sum.travel > 0 && <small>{ua ? `з них відрядження ${kc(Math.round(sum.travel))}` : `z toho cesty ${kc(Math.round(sum.travel))}`}</small>}</article>
      </div>
      {state.policyStored && <TravelSettings key={JSON.stringify(state.policy)} policy={state.policy} year={Number(month.slice(0, 4))} busy={busy} onSave={savePolicy} />}
      <div className="pay-actions">
        {actions.includes('fill') && <button type="button" className="home-btn" disabled={busy || toAdd.length === 0} onClick={fill}>{ua ? `Заповнити з графіка (${toAdd.length} дн. × 8 год)` : `Doplnit z rozvrhu (${toAdd.length} dní × 8 h)`}</button>}
        {actions.includes('check') && <button type="button" className="home-btn primary" disabled={busy || lines.every(l => l.hours === 0)} onClick={() => setStatus('checked')}>{ua ? 'Перевірено — закрити місяць' : 'Zkontrolováno — uzamknout'}</button>}
        {actions.includes('pay') && <button type="button" className="home-btn primary" disabled={busy} onClick={() => setStatus('paid')}>{ua ? 'Виплачено' : 'Vyplaceno'}</button>}
        {actions.includes('reopen') && <button type="button" className="home-btn" disabled={busy} onClick={() => setStatus('draft')}>{ua ? 'Відкрити знову' : 'Znovu otevřít'}</button>}
        <button type="button" className="home-btn" disabled={lines.length === 0} onClick={download}>{ua ? 'CSV для бухгалтера' : 'CSV pro účetní'}</button>
        {!demo && <button type="button" className="home-btn" onClick={() => setImporting(true)}>{ua ? 'Імпорт табеля з Excel' : 'Import výkazu'}</button>}
      </div></>}
      {message && <p className="crew-notice" role="status">{message}</p>}
      {pay && <PayDialog client={client} language={language} target={pay} onClose={paid => { setPay(null); if (paid) reload() }} />}
      {importing && <TimesheetImport client={client} tenantId={tenantId} ua={ua} members={state.members} projects={state.projects} onClose={() => setImporting(false)} onDone={m => { setMonth(m); reload() }} />}
      {adding && <QuickMember ua={ua} busy={busy} onAdd={addFirst} onCancel={() => setAdding(false)} />}
      {lines.length === 0 ? (adding || importing ? null : <div className="home-empty pay-empty"><b>{ua ? 'У бригаді поки нікого немає' : 'V týmu zatím nikdo není'}</b>
        <p>{ua ? 'Додайте людей — ім’я, телефон, ставку. Потім поставте їх у графік, і тут з’являться години та зарплати.' : 'Přidejte lidi a dejte je do rozvrhu.'}</p>
        <span className="pay-actions"><button type="button" className="home-btn primary" onClick={() => setAdding(true)}>{ua ? '＋ Додати першого працівника' : '＋ Přidat prvního pracovníka'}</button><button type="button" className="home-btn" onClick={() => setImporting(true)}>{ua ? 'Імпорт табеля з Excel' : 'Import výkazu z Excelu'}</button><button type="button" className="home-btn" onClick={() => setDemo(true)}>{ua ? 'Показати на прикладі' : 'Ukázat na příkladu'}</button></span></div>) :
      <ul className="pay-lines">{splitIdle(lines).busy.map(line => {
        const r = line.result, own = view!.logs.filter(l => l.member_id === line.member.id).sort((a, b) => a.work_date.localeCompare(b.work_date))
        return <li key={line.member.id} className="pay-line">
          <button type="button" className="pay-line-head" aria-expanded={open === line.member.id} onClick={() => setOpen(o => o === line.member.id ? null : line.member.id)}>
            <strong>{line.member.name}</strong>
            <span className="pay-kind">{line.member.engagement ? ENGAGEMENT_LABEL[line.member.engagement][ua ? 0 : 1] : (ua ? 'форма не обрана' : 'forma nezvolena')}</span>
            <span>{line.hours.toLocaleString('cs-CZ')} {ua ? 'год' : 'h'} · {line.days} {ua ? 'дн.' : 'dní'}</span>
            <span>{ua ? 'брутто' : 'hrubé'} <b>{kc(r.gross)}</b></span>
            <span>{ua ? 'на руки' : 'na ruku'} <b>{kc(r.net)}</b></span>
            <span>{ua ? 'фірмі' : 'firmě'} <b>{kc(Math.round(r.employerCost + line.travel))}</b></span>
          </button>
          {!line.member.engagement && !demo && <div className="pay-warn pay-form"><label>{ua ? 'Форма роботи:' : 'Forma práce:'} <select value="" disabled={busy} onChange={e => e.target.value && setForm(line.member.id, e.target.value as Engagement)}><option value="">{ua ? '— оберіть —' : '— zvolte —'}</option>{ENGAGEMENTS.map(k => <option key={k} value={k}>{ENGAGEMENT_LABEL[k][ua ? 0 : 1]}</option>)}</select></label><small>{ua ? 'Не знаєте? «Бригада й форми роботи» → профіль → порадник.' : 'Poradce je v profilu pracovníka.'}</small></div>}
          {line.advances > 0 && <div className="pay-warn"><span className="info">{ua ? `аванси −${kc(Math.round(line.advances))} · до виплати ${kc(Math.round(line.toPay))}` : `zálohy −${kc(Math.round(line.advances))} · k výplatě ${kc(Math.round(line.toPay))}`}</span></div>}
          {!demo && state.status === 'draft' && line.member.engagement !== 'osvc' && <div className="pay-warn pay-adv">{adv?.member === line.member.id
            ? <><input inputMode="decimal" aria-label={ua ? 'Сума авансу, Kč' : 'Částka zálohy, Kč'} placeholder={ua ? 'сума, Kč' : 'částka, Kč'} value={adv.amount} onChange={e => setAdv({ member: line.member.id, amount: e.target.value })} />
              <button type="button" className="home-btn primary" disabled={busy} onClick={() => void startAdvance(line.member)}>{ua ? 'Далі — оплатити' : 'Dál — zaplatit'}</button>
              <button type="button" className="home-btn" onClick={() => setAdv(null)}>{ua ? 'Скасувати' : 'Zrušit'}</button></>
            : <button type="button" className="home-btn" disabled={busy} onClick={() => setAdv({ member: line.member.id, amount: '' })}>{ua ? '💸 Аванс' : '💸 Záloha'}</button>}</div>}
          {line.travel > 0 && <div className="pay-warn"><span className="info">{ua ? `+ відрядження ${kc(Math.round(line.travel))} без податку` : `+ cestovní náhrady ${kc(Math.round(line.travel))}`}</span></div>}
          {line.travelBlocked && <div className="pay-warn"><span>{TRAVEL_BLOCK_LABEL[line.travelBlocked][ua ? 0 : 1]}</span></div>}
          {r.warnings.filter(w => w !== 'form_unset' || demo).length > 0 && <div className="pay-warn">{r.warnings.filter(w => w !== 'form_unset' || demo).map(w => <span key={w} className={w === 'osvc_invoice' ? 'info' : undefined}>{PAY_WARNING_LABEL[w][ua ? 0 : 1]}</span>)}{r.dppLeft !== null && r.dppLeft > 0 && <span>{ua ? `до ліміту DPP: ${kc(r.dppLeft)}` : `do limitu DPP: ${kc(r.dppLeft)}`}</span>}</div>}
          {open === line.member.id && <div className="pay-detail">
            {r.kind === 'fuska' && (() => { const [dpp] = compareForms(Number(month.slice(0, 4)), view!.logs.filter(l => l.member_id === line.member.id).map(l => ({ hours: Number(l.hours), rate_cents: l.rate_cents ?? line.member.hourly_rate_cents ?? 0 })))
              return <p className="pay-compare">{ua ? `Якби це була DPP: на руки ${kc(dpp.net)}, фірмі ${kc(dpp.employerCost)}. Оформіть DPP у профілі працівника.` : `Jako DPP: na ruku ${kc(dpp.net)}, firmě ${kc(dpp.employerCost)}. Uzavřete DPP v profilu pracovníka.`}</p> })()}
            {r.net !== null && <p>{ua ? 'Утримано' : 'Sraženo'}: {ua ? 'соц.' : 'soc.'} {kc(r.employee.social)} · {ua ? 'мед.' : 'zdr.'} {kc(r.employee.health)} · {r.employee.withholding ? (ua ? 'податок одразу 15 %' : 'srážková daň') : (ua ? 'податок' : 'daň')} {kc(r.employee.tax)}
              {' · '}{ua ? 'фірма платить' : 'firma platí'} {kc(r.employer.social + r.employer.health)}</p>}
            {own.length === 0 ? <p>{ua ? 'Годин за місяць немає.' : 'Žádné hodiny v měsíci.'}</p> :
            <table className="pay-days"><thead><tr><th>{ua ? 'Дата' : 'Datum'}</th><th>{ua ? 'Об’єкт' : 'Stavba'}</th><th>{ua ? 'Годин' : 'Hodin'}</th><th>{ua ? 'Ставка' : 'Sazba'}</th></tr></thead>
              <tbody>{own.map(l => <tr key={l.id ?? l.work_date + l.project_id}><td>{l.work_date.slice(8, 10)}.{l.work_date.slice(5, 7)}.</td><td>{(l.project_id ? view!.projects.get(l.project_id) : null) ?? (ua ? 'без об’єкта' : 'bez stavby')}</td>
                <td>{actions.includes('edit') ? <input key={String(l.hours)} defaultValue={String(l.hours).replace('.', ',')} inputMode="decimal" aria-label={ua ? 'Годин' : 'Hodin'} disabled={busy} onBlur={e => { if (e.target.value !== String(l.hours).replace('.', ',')) setHours(l, e.target.value) }} /> : String(l.hours).replace('.', ',')}</td>
                <td>{l.rate_cents != null ? kc(Math.round(l.rate_cents / 100)) : '—'}</td></tr>)}</tbody></table>}
          </div>}
        </li>
      })}{(() => { const idle = splitIdle(lines).idle; return idle.length > 0 && <li className="pay-idle">{ua ? 'Без годин цього місяця: ' : 'Bez hodin tento měsíc: '}{idle.map(l => l.member.name).join(', ')}</li> })()}</ul>}
    </>}
  </section>
}
