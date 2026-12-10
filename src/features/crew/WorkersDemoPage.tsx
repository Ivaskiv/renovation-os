import { useBackdropDismiss } from '../../shared/ui/useBackdropDismiss'
import type { createClient } from '@supabase/supabase-js'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  approvePending, applySchedule, previewSchedule, normalize, periodIncludes, summarize, validateNewWorker,
  type DemoShift, type DemoWorker, type Period, type WorkerType, type ScheduleInput,
} from './workersDemoLogic'
import {
  demoBrigades, demoProjects, demoShifts, demoSpecializations, demoWorkers,
} from './workersDemoData'
import './WorkersDemoPage.css'

const formatMoney = (amount: number) => `${new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(amount)} Kč`
const formatHours = (hours: number) => new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(hours)
const workerName = (worker?: DemoWorker) => worker ? [worker.firstName, worker.lastName].filter(Boolean).join(' ') : 'Невідомий'
const typeLabel = (type: WorkerType) => type === 'BRIGADE' ? 'БРИГАДНИК' : 'ПОСТІЙНИЙ'
type Client = ReturnType<typeof createClient>
type DictionaryEntry = { code: string; name_uk: string; name_cs: string; status: 'DRAFT' | 'APPROVED' }

function WorkerModal({ onClose, onCreate, client, tenantId, language, onDraftCreated }: { onClose: () => void; onCreate: (worker: DemoWorker, entries: DictionaryEntry[]) => void; client?: Client; tenantId?: string; language: 'ua' | 'cz'; onDraftCreated: () => void }) {
  const ua = language === 'ua'
  const [entries, setEntries] = useState<DictionaryEntry[]>([])
  const [dictionaryState, setDictionaryState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [adding, setAdding] = useState(false)
  const [nameUk, setNameUk] = useState('')
  const [nameCs, setNameCs] = useState('')
  const [creating, setCreating] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [pendingName, setPendingName] = useState('')
  const inFlight = useRef(false)

  useEffect(() => {
    let active = true
    void (async () => {
      if (!client || !tenantId) throw new Error('Unavailable')
      const all: DictionaryEntry[] = []
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await client.from('tenant_specializations').select('code,name_uk,name_cs,status').eq('tenant_id', tenantId).order('code').range(offset, offset + 999)
        if (error || !Array.isArray(data)) throw error || new Error('Invalid dictionary')
        all.push(...data as DictionaryEntry[])
        if (data.length < 1000) break
      }
      if (active) { setEntries(all); setDictionaryState('ready') }
    })().catch(() => { if (active) setDictionaryState('error') })
    return () => { active = false }
  }, [client, tenantId])

  async function createSpecialization() {
    if (inFlight.current) return
    const uk = nameUk.trim().replace(/\s+/gu, ' '), cs = nameCs.trim().replace(/\s+/gu, ' ')
    if (!uk || !cs || uk.length > 160 || cs.length > 160) { setFeedback(ua ? 'Вкажіть обидві назви (до 160 символів).' : 'Vyplňte oba názvy (nejvýše 160 znaků).'); return }
    if (!client || !tenantId) { setFeedback(ua ? 'Довідник недоступний.' : 'Číselník není dostupný.'); return }
    inFlight.current = true; setCreating(true); setFeedback(''); setPendingName('')
    try {
      const rpc = client.rpc as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }>
      const { data, error } = await rpc.call(client, 'create_tenant_specialization_draft', { p_tenant_id: tenantId, p_name_uk: uk, p_name_cs: cs })
      if (error) { if (error.code === '23505') { setFeedback(ua ? 'Така назва вже є у довіднику.' : 'Tento název již v číselníku existuje.'); return } throw error }
      const row = data as DictionaryEntry | null
      if (!row || row.status !== 'DRAFT' || !row.code || !row.name_uk || !row.name_cs) throw new Error('Invalid response')
      setEntries(previous => [...previous, row]); setPendingName(ua ? row.name_uk : row.name_cs); setNameUk(''); setNameCs(''); setAdding(false); onDraftCreated()
    } catch { setFeedback(ua ? 'Не вдалося зберегти. Спробуйте ще раз.' : 'Uložení se nezdařilo. Zkuste to znovu.') }
    finally { inFlight.current = false; setCreating(false) }
  }
  const approved = entries.filter(entry => entry.status === 'APPROVED')
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useBackdropDismiss(onClose)
  const [specialization, setSpecialization] = useState('')
  const [type, setType] = useState<WorkerType>('PERMANENT')
  const [brigadeId, setBrigadeId] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [rateCZK, setRateCZK] = useState('')
  const [secondarySpecializations, setSecondarySpecializations] = useState<string[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) node.showModal()
    return () => { if (node?.open) node.close() }
  }, [])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = validateNewWorker({ firstName, specialization, type, brigadeId, rateCZK, secondarySpecializations })
    if (result) { setError(result); return }
    onCreate({
      id: `demo-new-${Date.now()}`,
      firstName: firstName.trim(), lastName: lastName.trim(), type,
      primarySpecializationId: specialization,
      additionalSpecializationIds: secondarySpecializations,
      brigadeId: type === 'BRIGADE' ? brigadeId : null,
      rateCZK: rateCZK.trim() === '' ? null : Number(rateCZK),
      source: 'Введено у React-демо',
      sourceProvenance: 'Демо-запис у пам’яті браузера; не збережено у Supabase',
    }, approved)
  }

  return <dialog {...backdrop} ref={dialog} className="rw-dialog" onCancel={event => { event.preventDefault(); onClose() }} aria-labelledby="rw-modal-title" aria-describedby="rw-modal-desc">
    <div className="rw-modal-header">
      <div><span className="rw-pill">НОВИЙ ПРАЦІВНИК · ДЕМО</span><h2 id="rw-modal-title">Додати до команди</h2><p id="rw-modal-desc">Спочатку спеціалізація. Запис зберігається лише до перезавантаження сторінки.</p></div>
      <button className="modal-close" type="button" aria-label="Закрити форму" onClick={onClose}><span aria-hidden="true">×</span></button>
    </div>
    <form className="rw-form" onSubmit={submit} noValidate>
      <label className="rw-field">ОСНОВНА СПЕЦІАЛІЗАЦІЯ *
        <select value={specialization} onChange={e => { setSpecialization(e.target.value); setSecondarySpecializations(previous => previous.filter(code => code !== e.target.value)); setError('') }} autoFocus>
          <option value="">ОБЕРІТЬ СПЕЦІАЛІЗАЦІЮ</option>
          {approved.map(s => <option value={s.code} key={s.code}>{ua ? s.name_uk : s.name_cs} · {ua ? s.name_cs : s.name_uk}</option>)}
        </select>
      </label>
      {dictionaryState === 'loading' && <p role="status">{ua ? 'Завантаження спеціалізацій…' : 'Načítání specializací…'}</p>}
      {dictionaryState === 'error' && <p role="alert">{ua ? 'Не вдалося завантажити довідник.' : 'Číselník se nepodařilo načíst.'}</p>}
      <button type="button" className="rw-secondary" aria-expanded={adding} aria-controls="rw-new-specialization" onClick={() => { setAdding(value => !value); setFeedback('') }}>{ua ? '+ ДОДАТИ НОВУ' : '+ PŘIDAT NOVOU'}</button>
      {adding && <div id="rw-new-specialization" className="rw-field"><label>{ua ? 'Назва українською' : 'Ukrajinský název'}<input value={nameUk} maxLength={160} onChange={e => setNameUk(e.target.value)} /></label><label>{ua ? 'Назва чеською' : 'Český název'}<input value={nameCs} maxLength={160} onChange={e => setNameCs(e.target.value)} /></label><button type="button" className="rw-secondary" disabled={creating || dictionaryState !== 'ready'} onClick={() => void createSpecialization()}>{creating ? (ua ? 'Збереження…' : 'Ukládání…') : (ua ? 'ЗБЕРЕГТИ СПЕЦІАЛІЗАЦІЮ' : 'ULOŽIT SPECIALIZACI')}</button></div>}
      {feedback && <p role="alert" className="rw-error">{feedback}</p>}
      {pendingName && <p role="status">{pendingName} · {ua ? 'На перевірці' : 'Ke kontrole'}</p>}
      <div className="rw-field"><span>ТИП ПРАЦІВНИКА *</span>
        <div className="rw-type-options" role="group" aria-label="Тип працівника">
          <button type="button" aria-pressed={type === 'PERMANENT'} onClick={() => { setType('PERMANENT'); setError('') }}>ПОСТІЙНИЙ</button>
          <button type="button" aria-pressed={type === 'BRIGADE'} onClick={() => { setType('BRIGADE'); setError('') }}>БРИГАДНИК</button>
        </div>
      </div>
      {type === 'BRIGADE' && <label className="rw-field">БРИГАДА *
        <select value={brigadeId} onChange={e => { setBrigadeId(e.target.value); setError('') }}><option value="">ОБЕРІТЬ БРИГАДУ</option>{demoBrigades.map(b => <option value={b.id} key={b.id}>{b.name}</option>)}</select>
      </label>}
      <div className="rw-split">
        <label className="rw-field">ІМ’Я *<input value={firstName} maxLength={60} onChange={e => { setFirstName(e.target.value); setError('') }} placeholder="Ім’я" /></label>
        <label className="rw-field">ПРІЗВИЩЕ (необов’язково)<input value={lastName} maxLength={60} onChange={e => setLastName(e.target.value)} placeholder="Можна не вказувати" /></label>
      </div>
      <details className="rw-extras"><summary>ДОДАТКОВО: інші спеціалізації та ставка</summary>
        <div className="rw-extra-list">{approved.filter(s => s.code !== specialization).map(s => <label key={s.code}><input type="checkbox" checked={secondarySpecializations.includes(s.code)} onChange={e => setSecondarySpecializations(current => e.target.checked ? [...current, s.code] : current.filter(code => code !== s.code))} />{ua ? s.name_uk : s.name_cs}</label>)}</div>
        <label className="rw-field">СТАВКА, Kč/год (необов’язково)<input type="number" step="0.01" min="0" value={rateCZK} onChange={e => setRateCZK(e.target.value)} placeholder="Не переноситься автоматично" /></label>
      </details>
      {error && <p role="alert" className="rw-error">{error}</p>}
      <div className="rw-form-actions"><button type="button" className="rw-secondary" onClick={onClose}>СКАСУВАТИ</button><button type="submit" className="rw-primary">ЗБЕРЕГТИ · ДЕМО</button></div>
    </form>
  </dialog>
}

export default function WorkersDemoPage({ projects = [], client, tenantId, language = 'ua', onDraftCreated = () => {} }: { projects?: { id: string; name: string }[]; client?: Client; tenantId?: string; language?: 'ua' | 'cz'; onDraftCreated?: () => void }) {
  const [createdSpecialties, setCreatedSpecialties] = useState<DictionaryEntry[]>([])
  const [workers, setWorkers] = useState<DemoWorker[]>(() => [...demoWorkers])
  const [shifts, setShifts] = useState<DemoShift[]>(() => [...demoShifts])
  const projectOptions = [...projects, ...demoProjects.map(name => ({ id: name, name: `${name} · ДЕМО` })).filter(project => !projects.some(real => real.id === project.id))]
  const [tab, setTab] = useState<'workers' | 'plan' | 'timesheet' | 'payroll'>('workers')
  const [viewDate, setViewDate] = useState('2026-11-20')
  const [schedule, setSchedule] = useState<ScheduleInput>({ projectId: '', workerIds: demoWorkers.map(worker => worker.id), from: '2026-11-24', to: '2026-11-27', weekdays: [1, 2, 3, 4, 5], startTime: '07:00', endTime: '16:00', breakMinutes: 60 })
  const [reviewed, setReviewed] = useState(false)
  const updateSchedule = (patch: Partial<ScheduleInput>) => { setSchedule(current => ({ ...current, ...patch })); setReviewed(false) }
  const preview = previewSchedule(shifts, workers, projectOptions.map(project => project.id), schedule)
  const [period, setPeriod] = useState<Period>('week')
  const [filter, setFilter] = useState<'all' | WorkerType>('all')
  const [query, setQuery] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [message, setMessage] = useState('')

  const workerById = useMemo(() => new Map(workers.map(w => [w.id, w])), [workers])
  const specialtyByCode = useMemo(() => new Map([...demoSpecializations.map(s => [s.code, s] as const), ...createdSpecialties.map(s => [s.code, { nameUk: s.name_uk, nameCs: s.name_cs }] as const)]), [createdSpecialties])
  const summary = useMemo(() => summarize(workers, shifts, [], period, viewDate), [workers, shifts, period, viewDate])
  const periodShifts = useMemo(() => shifts.filter(s => periodIncludes(s.date, period, viewDate)), [shifts, period, viewDate])
  const outstandingPending = periodShifts.filter(s => s.status === 'PENDING')
  const visibleWorkers = workers.filter(worker => {
    const specialty = specialtyByCode.get(worker.primarySpecializationId)
    const words = [worker.firstName, worker.lastName, specialty?.nameUk, specialty?.nameCs].join(' ')
    return (filter === 'all' || filter === worker.type) && normalize(words).includes(normalize(query))
  })
  function createWorker(worker: DemoWorker, entries: DictionaryEntry[]) {
    setCreatedSpecialties(entries)
    setWorkers(previous => [...previous, worker])
    setShowModal(false)
    setMessage(`${workerName(worker)} доданий тільки до React-демо.`)
  }
  return <div className="rw-page" id="workers">
    <header className="rw-header">
      <div><p>Постійні працівники та бригадники · демо</p></div>
      {tab === 'workers' && <button className="rw-primary" type="button" onClick={() => setShowModal(true)}>+ ДОДАТИ ПРАЦІВНИКА · ДЕМО</button>}
    </header>
    <p className="rw-demo-note" role="note"><span className="rw-dot" />ДЕМО · 5 імен та історичних ставок наведено за наданою Excel-вибіркою; спеціалізації є демо-чернетками; типи та бригади — синтетичні. 5 записів по 11 годин на kralupy2 — повідомлення власника від 20.11.2026, не підтверджений табель. Дані лише в пам’яті; реальний облік працівників та ідентифікація ще не підключені.</p>
    {message && <p className="rw-alert" role="status">{message} <button type="button" onClick={() => setMessage('')} aria-label="Закрити повідомлення">×</button></p>}

    <nav className="rw-tabs" aria-label="Розділи команди">{([['workers', 'ПРАЦІВНИКИ'], ['plan', 'ГРАФІК'], ['timesheet', 'ТАБЕЛЬ'], ['payroll', 'ВИПЛАТИ']] as const).map(([key, label]) => <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>{label}</button>)}</nav>
    <div className="rw-period-bar"><div><strong>Показники команди</strong><small>Часова зона Europe/Prague · демо</small></div><label>Дата <input type="date" value={viewDate} onChange={e => setViewDate(e.target.value)} /></label><div role="group" className="rw-filters" aria-label="Період">{(['day', 'week', 'month'] as const).map(p => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>{p === 'day' ? 'ДЕНЬ' : p === 'week' ? 'ТИЖДЕНЬ' : 'МІСЯЦЬ'}</button>)}</div></div>
    <div className="rw-kpis">
      {[
        ['Працівників', workers.length, `${workers.filter(w => w.type === 'PERMANENT').length} постійних · ${workers.filter(w => w.type === 'BRIGADE').length} бригадників`],
        ['Повідомлено годин', `${formatHours(summary.reportedHours)} год`, 'Без геопідтвердження'],
        ['Підтверджено годин', `${formatHours(summary.approvedHours)} год`, 'Для нарахування'],
      ].map(([label, value, details]) => <div className="rw-kpi" key={label}><strong>{value}</strong><span>{label}</span><small>{details}</small></div>)}
    </div>

    {tab === 'workers' && <section className="rw-section rw-worker-list" aria-label="Список працівників"><div className="rw-toolbar"><strong>Список працівників</strong><input value={query} onChange={e => setQuery(e.target.value)} type="search" aria-label="Пошук працівників" placeholder="Ім’я або спеціалізація" /></div><div className="rw-filters rw-list-filters" role="group" aria-label="Тип працівника">{([['all', 'УСІ'], ['PERMANENT', 'ПОСТІЙНІ'], ['BRIGADE', 'БРИГАДНИКИ']] as const).map(([key, label]) => <button type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} key={key}>{label}</button>)}</div>
      {visibleWorkers.length ? visibleWorkers.map(worker => { const spec = specialtyByCode.get(worker.primarySpecializationId); return <article className="rw-person" key={worker.id}><div className="rw-avatar">{worker.firstName[0]?.toUpperCase()}</div><div className="rw-person-main"><strong>{workerName(worker)}</strong><small>{spec ? `${spec.nameUk} · ${spec.nameCs}` : 'Спеціалізація не вибрана'} <i>· ДЕМО</i></small><small>{worker.rateCZK === null ? 'Ставку не вказано' : `${formatMoney(worker.rateCZK)}/год · історичне значення Excel`}</small></div><div className="rw-person-right"><span>{typeLabel(worker.type)} · ДЕМО</span>{worker.brigadeId && <small>Бригада · ДЕМО</small>}</div></article> }) : <p className="rw-empty">За цими параметрами працівників немає.</p>}
    </section>}

    {tab === 'plan' && <section className="rw-section rw-plan"><h2>Створити графік · ДЕМО</h2>
      <form onSubmit={e => { e.preventDefault(); setReviewed(true) }}>
        <div className="rw-plan-fields">
          <label>STAVBA<select value={schedule.projectId} onChange={e => updateSchedule({ projectId: e.target.value })}><option value="">Оберіть STAVBA</option>{projectOptions.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
          <label>Від<input type="date" value={schedule.from} onChange={e => updateSchedule({ from: e.target.value })} /></label><label>До<input type="date" value={schedule.to} onChange={e => updateSchedule({ to: e.target.value })} /></label>
          <label>Початок<input type="time" value={schedule.startTime} onChange={e => updateSchedule({ startTime: e.target.value })} /></label><label>Кінець<input type="time" value={schedule.endTime} onChange={e => updateSchedule({ endTime: e.target.value })} /></label><label>Перерва, хв<input type="number" min="0" value={Number.isNaN(schedule.breakMinutes) ? '' : schedule.breakMinutes} onChange={e => updateSchedule({ breakMinutes: e.target.value === '' ? NaN : Number(e.target.value) })} /></label>
        </div>
        <fieldset className="rw-plan-checks"><legend>Працівники</legend>{workers.map(worker => <label key={worker.id}><input type="checkbox" checked={schedule.workerIds.includes(worker.id)} onChange={e => updateSchedule({ workerIds: e.target.checked ? [...schedule.workerIds, worker.id] : schedule.workerIds.filter(id => id !== worker.id) })} />{workerName(worker)}</label>)}</fieldset>
        <fieldset className="rw-plan-checks"><legend>Дні тижня</legend>{['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'НД'].map((day, i) => <label key={day}><input type="checkbox" checked={schedule.weekdays.includes(i + 1)} onChange={e => updateSchedule({ weekdays: e.target.checked ? [...schedule.weekdays, i + 1] : schedule.weekdays.filter(d => d !== i + 1) })} />{day}</label>)}</fieldset>
        <button className="rw-secondary" type="submit">ПЕРЕГЛЯНУТИ ПЛАН</button>
      </form>
      {reviewed && <div className="rw-plan-review" role="status">{preview.error && <p className="rw-error">{preview.error}</p>}
        <p>Нові: {preview.newRows.length} · Додати план: {preview.attachPlans.length} · Повтори: {preview.skipped} · Конфлікти: {preview.conflicts.length} · Нових планових годин: {formatHours(preview.totalHours)}</p>
        <ul>{preview.newRows.map(row => <li key={row.id}>Нова: {row.date} · {workerName(workerById.get(row.workerId))} · {row.plannedHours} год</li>)}{preview.attachPlans.map(plan => { const row = shifts.find(s => s.id === plan.id)!; return <li key={plan.id}>Додати: {row.date} · {workerName(workerById.get(row.workerId))} · {plan.plannedHours} год</li> })}{preview.conflicts.map(text => <li key={text}>Конфлікт: {text}</li>)}{shifts.filter(row => row.projectId === schedule.projectId && row.date >= schedule.from && row.date <= schedule.to && schedule.workerIds.includes(row.workerId) && row.plannedHours !== null && !preview.conflicts.some(conflict => conflict.startsWith(`${row.workerId} · ${row.date}`)) && schedule.weekdays.includes(new Date(`${row.date}T12:00:00Z`).getUTCDay() || 7)).map(row => <li key={row.id}>Повтор: {row.date} · {workerName(workerById.get(row.workerId))} · {row.plannedHours} год</li>)}</ul>
        <button type="button" className="rw-primary" disabled={!!preview.error || !!preview.conflicts.length || !(preview.newRows.length + preview.attachPlans.length)} onClick={() => { setShifts(current => applySchedule(current, previewSchedule(current, workers, projectOptions.map(p => p.id), schedule))); setViewDate(schedule.from); setReviewed(false); setMessage('ДЕМО: план збережено в пам’яті. Фактичні години та виплати не змінено.') }}>СТВОРИТИ ГРАФІК · ДЕМО</button></div>}
      <h3>Графік за вибраний період</h3><div className="rw-table-wrap"><table><thead><tr><th>Дата</th><th>STAVBA</th><th>Працівник</th><th>План, год</th></tr></thead><tbody>{periodShifts.filter(row => row.plannedHours !== null).map(row => <tr key={row.id}><td>{row.date}</td><td>{projectOptions.find(p => p.id === row.projectId)?.name ?? row.projectId}</td><td>{workerName(workerById.get(row.workerId))}</td><td>{row.plannedHours}</td></tr>)}</tbody></table></div>
    </section>}
    {tab === 'timesheet' && <section className="rw-section" aria-labelledby="rw-timesheet"><div className="rw-section-title"><h2 id="rw-timesheet">Табель</h2><small>План / повідомлено / підтверджено</small></div>
      {outstandingPending.length > 0 && <div className="rw-approval"><div><strong>{outstandingPending.length} змін на перевірці · {formatHours(outstandingPending.reduce((s, row) => s + (row.actualHours ?? 0), 0))} год</strong><small>Відмітки власника — не GPS. Підтвердження змінює тільки демодані.</small></div><button type="button" className="rw-primary" onClick={() => { setShifts(current => approvePending(current, outstandingPending.map(s => s.id))); setMessage('ДЕМО: записи підтверджено. Перераховано години.') }}>ПІДТВЕРДИТИ · ДЕМО</button></div>}
      <div className="rw-table-wrap"><table><thead><tr><th>Дата</th><th>STAVBA</th><th>Працівник</th><th>План, год</th><th>Повідомлено, год</th><th>Підтверджено, год</th><th>Статус</th></tr></thead><tbody>{periodShifts.length ? periodShifts.map(row => <tr key={row.id}><td>{row.date}</td><td>{row.projectId}</td><td>{workerName(workerById.get(row.workerId))}</td><td>{row.plannedHours ?? '—'}</td><td>{row.actualHours ?? '—'}</td><td>{row.status === 'APPROVED' ? row.actualHours : '—'}</td><td>{row.status === 'PENDING' ? 'На перевірці' : row.status === 'APPROVED' ? 'Підтверджено' : 'Заплановано'}</td></tr>) : <tr><td colSpan={7}>Немає змін у вибраному періоді.</td></tr>}</tbody></table></div>
    </section>}
    {tab === 'payroll' && <section className="rw-section rw-plan"><h2>Виплати · ДЕМО</h2><p>Підтверджених виплат у цьому демо немає. Години не означають оплату.</p></section>}

    {showModal && <WorkerModal onClose={() => setShowModal(false)} onCreate={createWorker} client={client} tenantId={tenantId} language={language} onDraftCreated={onDraftCreated} />}
  </div>
}
