import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  approvePending, applySchedule, normalize, paymentPeriodTotals, periodIncludes, previewSchedule, summarize, validateNewWorker,
  type DemoPayment, type DemoShift, type DemoWorker, type PaymentType, type Period, type WorkerType, type ScheduleInput,
} from './workersDemoLogic'
import {
  demoBrigades, demoProjects, demoShifts, demoSpecializations, demoWorkers,
} from './workersDemoData'
import './WorkersDemoPage.css'

const initialDate = '2026-11-20'
const formatMoney = (amount: number) => `${new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(amount)} Kč`
const formatHours = (hours: number) => new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(hours)
const workerName = (worker?: DemoWorker) => worker ? [worker.firstName, worker.lastName].filter(Boolean).join(' ') : 'Невідомий'
const typeLabel = (type: WorkerType) => type === 'BRIGADE' ? 'БРИГАДНИК' : 'ПОСТІЙНИЙ'
const paymentLabel: Record<PaymentType, string> = {
  ADVANCE: 'Аванс', SALARY: 'Зарплата', PREVIOUS_MONTH_TOP_UP: 'Доплата за минулий місяць',
}

function WorkerModal({ onClose, onCreate }: { onClose: () => void; onCreate: (worker: DemoWorker) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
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
    })
  }

  return <dialog ref={dialog} className="rw-dialog" onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) onClose() }} aria-labelledby="rw-modal-title" aria-describedby="rw-modal-desc">
    <div className="rw-modal-header">
      <div><span className="rw-pill">НОВИЙ ПРАЦІВНИК · ДЕМО</span><h2 id="rw-modal-title">Додати до команди</h2><p id="rw-modal-desc">Спочатку спеціалізація. Запис зберігається лише до перезавантаження сторінки.</p></div>
      <button className="rw-close" type="button" aria-label="Закрити форму" onClick={onClose}>×</button>
    </div>
    <form className="rw-form" onSubmit={submit} noValidate>
      <label className="rw-field">ОСНОВНА СПЕЦІАЛІЗАЦІЯ *
        <select value={specialization} onChange={e => { setSpecialization(e.target.value); setSecondarySpecializations(previous => previous.filter(code => code !== e.target.value)); setError('') }} autoFocus>
          <option value="">ОБЕРІТЬ СПЕЦІАЛІЗАЦІЮ</option>
          {demoSpecializations.map(s => <option value={s.code} key={s.code}>{s.nameUk} · {s.nameCs}</option>)}
        </select>
        <small>20 чернеток із корпоративного Excel · лише для демо</small>
      </label>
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
        <div className="rw-extra-list">{demoSpecializations.filter(s => s.code !== specialization).map(s => <label key={s.code}><input type="checkbox" checked={secondarySpecializations.includes(s.code)} onChange={e => setSecondarySpecializations(current => e.target.checked ? [...current, s.code] : current.filter(code => code !== s.code))} />{s.nameUk}</label>)}</div>
        <label className="rw-field">СТАВКА, Kč/год (необов’язково)<input type="number" step="0.01" min="0" value={rateCZK} onChange={e => setRateCZK(e.target.value)} placeholder="Не переноситься автоматично" /></label>
      </details>
      {error && <p role="alert" className="rw-error">{error}</p>}
      <div className="rw-form-actions"><button type="button" className="rw-secondary" onClick={onClose}>СКАСУВАТИ</button><button type="submit" className="rw-primary">ЗБЕРЕГТИ · ДЕМО</button></div>
    </form>
  </dialog>
}

export default function WorkersDemoPage() {
  const [workers, setWorkers] = useState<DemoWorker[]>(() => [...demoWorkers])
  const [shifts, setShifts] = useState<DemoShift[]>(() => [...demoShifts])
  const [payments, setPayments] = useState<DemoPayment[]>([])
  const [period, setPeriod] = useState<Period>('week')
  const [viewDate, setViewDate] = useState(initialDate)
  const [activeTab, setActiveTab] = useState<'workers' | 'plan' | 'timesheet' | 'payroll' | 'workerDemo'>('workers')
  const [scheduleInput, setScheduleInput] = useState<ScheduleInput>({
    projectId: 'kralupy2', workerIds: demoWorkers.map(worker => worker.id),
    from: '2026-11-24', to: '2026-11-27', weekdays: [1, 2, 3, 4, 5],
    startTime: '07:00', endTime: '16:00', breakMinutes: 60,
  })
  const [reviewedSignature, setReviewedSignature] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | WorkerType>('all')
  const [query, setQuery] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [selectedWorkerId, setSelectedWorkerId] = useState('xlsx-1')
  const [clockStart, setClockStart] = useState<number | null>(null)
  const [clockWorkerId, setClockWorkerId] = useState<string | null>(null)
  const [clockNotice, setClockNotice] = useState('Геолокація в демо не збирається.')
  const [showPaymentForm, setShowPaymentForm] = useState(false)
  const [payWorkerId, setPayWorkerId] = useState('xlsx-1')
  const [payType, setPayType] = useState<PaymentType>('ADVANCE')
  const [payAmount, setPayAmount] = useState('')
  const [payPeriod, setPayPeriod] = useState('2026-11')
  const [payError, setPayError] = useState('')
  const [message, setMessage] = useState('')

  const workerById = useMemo(() => new Map(workers.map(w => [w.id, w])), [workers])
  const specialtyByCode = useMemo(() => new Map(demoSpecializations.map(s => [s.code, s])), [])
  const summary = useMemo(() => summarize(workers, shifts, payments, period, viewDate), [workers, shifts, payments, period, viewDate])
  const periodShifts = useMemo(() => shifts.filter(s => periodIncludes(s.date, period, viewDate)), [shifts, period, viewDate])
  const periodPayments = useMemo(() => payments.filter(p => periodIncludes(p.date, period, viewDate)), [payments, period, viewDate])
  const outstandingPending = periodShifts.filter(s => s.status === 'PENDING')
  const visibleWorkers = workers.filter(worker => {
    const specialty = specialtyByCode.get(worker.primarySpecializationId)
    const words = [worker.firstName, worker.lastName, specialty?.nameUk, specialty?.nameCs].join(' ')
    return (filter === 'all' || filter === worker.type) && normalize(words).includes(normalize(query))
  })
  const selectedWorker = workerById.get(selectedWorkerId)
  const month = viewDate.slice(0, 7)
  const monthShifts = shifts.filter(s => s.date.startsWith(month))
  const monthSummary = summarize(workers, monthShifts, payments, 'month', viewDate)
  const monthPayments = paymentPeriodTotals(payments, month)
  const planRows = shifts.filter(shift => shift.plannedHours !== null && shift.projectId === scheduleInput.projectId && shift.date >= scheduleInput.from && shift.date <= scheduleInput.to).sort((a, b) => a.date.localeCompare(b.date) || a.workerId.localeCompare(b.workerId))
  const scheduleSignature = JSON.stringify(scheduleInput)
  const planPreview = useMemo(() => previewSchedule(shifts, workers, demoProjects, scheduleInput), [shifts, workers, scheduleInput])
  const scheduleReviewed = reviewedSignature === scheduleSignature
  const validPlan = !planPreview.error && planPreview.conflicts.length === 0 && (planPreview.newRows.length + planPreview.attachPlans.length) > 0
  function updateSchedule(patch: Partial<ScheduleInput>) { setScheduleInput(current => ({ ...current, ...patch })); setReviewedSignature(null) }
  function confirmSchedule() {
    if (!scheduleReviewed || !validPlan) return
    const verified = previewSchedule(shifts, workers, demoProjects, scheduleInput)
    if (verified.error || verified.conflicts.length) return
    setShifts(current => applySchedule(current, verified))
    setReviewedSignature(null)
    setViewDate(scheduleInput.from)
    setMessage(`ДЕМО: план оновлено. Нових змін: ${verified.newRows.length}; доповнено планом: ${verified.attachPlans.length}; без змін: ${verified.skipped}. Фактичні години та виплати не змінено.`)
  }
  const currentMonthPaid = monthPayments.advances + monthPayments.salaries + monthPayments.topUps

  function createWorker(worker: DemoWorker) {
    setWorkers(previous => [...previous, worker])
    setShowModal(false)
    setMessage(`${workerName(worker)} доданий тільки до React-демо.`)
  }
  function addPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amount = Number(payAmount)
    if (!Number.isFinite(amount) || amount <= 0) { setPayError('Вкажіть додатну суму.'); return }
    if (!/^\d{4}-\d{2}$/.test(payPeriod)) { setPayError('Вкажіть місяць нарахування.'); return }
    setPayments(current => [...current, { id: `payment-new-${Date.now()}`, workerId: payWorkerId, date: initialDate, payPeriod, type: payType, amountCZK: amount, status: 'PENDING', source: 'SYNTHETIC_DEMO' }])
    setPayAmount('')
    setPayError('')
    setShowPaymentForm(false)
    setMessage('Створено ДЕМО-операцію зі статусом «Очікує»; гроші не переказано.')
  }
  const employeeShifts = shifts.filter(s => s.workerId === selectedWorkerId && s.date.startsWith(month))
  const employeeApprovedHours = employeeShifts.filter(s => s.status === 'APPROVED').reduce((sum, s) => sum + (s.actualHours ?? 0), 0)
  const employeeAccrual = selectedWorker?.rateCZK == null ? null : employeeApprovedHours * selectedWorker.rateCZK
  const employeePaid = payments.filter(p => p.workerId === selectedWorkerId && p.payPeriod === month && p.status === 'CONFIRMED').reduce((sum, p) => sum + p.amountCZK, 0)
  const employeeNext = shifts.find(s => s.workerId === selectedWorkerId && s.plannedHours !== null && s.date >= viewDate)
  const running = clockStart !== null && clockWorkerId === selectedWorkerId

  return <div className="rw-page">
    <header className="rw-header">
      <div><h1>Працівники</h1><p>Постійні працівники та бригадники · спеціалізація · графік · табель · виплати</p></div>
      <button className="rw-primary" type="button" onClick={() => setShowModal(true)}>+ ДОДАТИ ПРАЦІВНИКА</button>
    </header>
    <p className="rw-demo-note" role="note"><span className="rw-dot" />ДЕМО · 5 імен і ставок взято з Excel власника; спеціалізації, типи, зміни та платежі — демонстраційні. Без запису в БД чи геолокації.</p>
    {message && <p className="rw-alert" role="status">{message} <button type="button" onClick={() => setMessage('')} aria-label="Закрити повідомлення">×</button></p>}

    <nav className="rw-tabs" aria-label="Розділи команди">
      {([['workers', '1. ПРАЦІВНИКИ'], ['plan', '2. ГРАФІК'], ['timesheet', '3. ТАБЕЛЬ'], ['payroll', '4. ВИПЛАТИ'], ['workerDemo', 'КАБІНЕТ · ДЕМО']] as const).map(([tab, label]) =>
        <button key={tab} type="button" aria-current={activeTab === tab ? 'page' : undefined} onClick={() => setActiveTab(tab)}>{label}</button>
      )}
    </nav>
    <div className="rw-period-bar"><div><strong>Показники команди</strong><small>Період від {viewDate} · Europe/Prague · ДЕМО</small></div><div className="rw-period-actions"><label>Дата <input type="date" value={viewDate} onChange={event => setViewDate(event.target.value)} /></label><div role="group" className="rw-filters" aria-label="Період">{(['day', 'week', 'month'] as const).map(p => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>{p === 'day' ? 'ДЕНЬ' : p === 'week' ? 'ТИЖДЕНЬ' : 'МІСЯЦЬ'}</button>)}</div></div></div>
    <div className="rw-kpis">
      {[
        ['Працівники', workers.length, 'Реєстр · ДЕМО'],
        ['Планові зміни', summary.plannedShifts, 'Створюються в розділі ГРАФІК'],
        ['Факт на перевірці', `${formatHours(summary.reportedHours - summary.approvedHours)} год`, 'Не є GPS-підтвердженням'],
      ].map(([label, value, details]) => <div className="rw-kpi" key={label}><strong>{value}</strong><span>{label}</span><small>{details}</small></div>)}
    </div>

    {activeTab === 'workers' && <section className="rw-section rw-worker-list" aria-label="Список працівників"><div className="rw-toolbar"><strong>Список працівників</strong><input value={query} onChange={e => setQuery(e.target.value)} type="search" aria-label="Пошук працівників" placeholder="Ім’я або спеціалізація" /></div><div className="rw-filters rw-list-filters" role="group" aria-label="Тип працівника">{([['all', 'УСІ'], ['PERMANENT', 'ПОСТІЙНІ'], ['BRIGADE', 'БРИГАДНИКИ']] as const).map(([key, label]) => <button type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} key={key}>{label}</button>)}</div>
      {visibleWorkers.length ? visibleWorkers.map(worker => { const spec = specialtyByCode.get(worker.primarySpecializationId); return <article className="rw-person" key={worker.id}><div className="rw-avatar">{worker.firstName[0]?.toUpperCase()}</div><div className="rw-person-main"><strong>{workerName(worker)}</strong><small>{spec ? `${spec.nameUk} · ${spec.nameCs}` : 'Спеціалізація не вибрана'} <i>· ДЕМО</i></small><small>{worker.rateCZK === null ? 'Ставку не вказано' : `${formatMoney(worker.rateCZK)}/год · історичне значення Excel`}</small></div><div className="rw-person-right"><span>{typeLabel(worker.type)}</span>{worker.brigadeId && <small>Бригада · ДЕМО</small>}</div></article> }) : <p className="rw-empty">За цими параметрами працівників немає.</p>}
    </section>}


    {activeTab === 'plan' && <section className="rw-section rw-plan" aria-labelledby="rw-plan-heading">
      <div className="rw-section-title"><h2 id="rw-plan-heading">Створити графік</h2><small>Спочатку план · потім фактичний табель · далі нарахування</small></div>
      <form onSubmit={event => { event.preventDefault(); setReviewedSignature(scheduleSignature) }}>
        <div className="rw-plan-fields">
          <label>STAVBA<select value={scheduleInput.projectId} onChange={event => updateSchedule({ projectId: event.target.value })}>{demoProjects.map(project => <option key={project} value={project}>{project}</option>)}</select></label>
          <label>Від<input type="date" value={scheduleInput.from} onChange={event => updateSchedule({ from: event.target.value })} /></label>
          <label>До<input type="date" value={scheduleInput.to} onChange={event => updateSchedule({ to: event.target.value })} /></label>
          <label>Початок<input type="time" value={scheduleInput.startTime} onChange={event => updateSchedule({ startTime: event.target.value })} /></label>
          <label>Кінець<input type="time" value={scheduleInput.endTime} onChange={event => updateSchedule({ endTime: event.target.value })} /></label>
          <label>Перерва, хв<input type="number" min="0" max="960" step="1" value={scheduleInput.breakMinutes} onChange={event => updateSchedule({ breakMinutes: Number(event.target.value) })} /></label>
        </div>
        <fieldset className="rw-plan-checks"><legend>Працівники</legend>{workers.map(worker => <label key={worker.id}><input type="checkbox" checked={scheduleInput.workerIds.includes(worker.id)} onChange={event => updateSchedule({ workerIds: event.target.checked ? [...scheduleInput.workerIds, worker.id] : scheduleInput.workerIds.filter(id => id !== worker.id) })} />{workerName(worker)}</label>)}</fieldset>
        <fieldset className="rw-plan-checks"><legend>Дні тижня</legend>{(['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'НД'] as const).map((label, index) => <label key={label}><input type="checkbox" checked={scheduleInput.weekdays.includes(index + 1)} onChange={event => updateSchedule({ weekdays: event.target.checked ? [...scheduleInput.weekdays, index + 1] : scheduleInput.weekdays.filter(day => day !== index + 1) })} />{label}</label>)}</fieldset>
        <button type="submit" className="rw-secondary">ПЕРЕГЛЯНУТИ ПЛАН</button>
      </form>
      {scheduleReviewed && <div className="rw-plan-review" role="status">
        {planPreview.error && <p className="rw-error">{planPreview.error}</p>}
        {!!planPreview.conflicts.length && <><strong>Конфлікти — нічого не буде записано:</strong><ul>{planPreview.conflicts.slice(0, 10).map(text => <li key={text}>{text}</li>)}</ul>{planPreview.conflicts.length > 10 && <p>Ще {planPreview.conflicts.length - 10} конфліктів.</p>}</>}
        {!planPreview.error && !planPreview.conflicts.length && <><strong>Нові: {planPreview.newRows.length} · Додати план до наявного табеля: {planPreview.attachPlans.length} · Пропущено повтори: {planPreview.skipped}</strong><p>Додаткових планових людино-годин: {formatHours(planPreview.totalHours)}. Факт, GPS, підтвердження та зарплата не змінюються.</p></>}
        <button type="button" className="rw-primary" disabled={!validPlan} onClick={confirmSchedule}>ЗБЕРЕГТИ ГРАФІК · ДЕМО</button>
      </div>}
      <div className="rw-plan-existing"><strong>Поточний план на обраний період: {planRows.length} змін</strong><div className="rw-table-wrap"><table><thead><tr><th>Дата</th><th>Працівник</th><th>Час</th><th>Перерва</th><th>Години</th></tr></thead><tbody>{planRows.length ? planRows.map(row => <tr key={row.id}><td>{row.date}</td><td>{workerName(workerById.get(row.workerId))}</td><td>{row.startTime && row.endTime ? `${row.startTime}–${row.endTime}` : 'Не вказано (історичний план)'}</td><td>{row.breakMinutes == null ? '—' : `${row.breakMinutes} хв`}</td><td>{formatHours(row.plannedHours ?? 0)}</td></tr>) : <tr><td colSpan={5}>Планових змін ще немає.</td></tr>}</tbody></table></div></div>
      <p className="rw-demo-note">Записи існують лише до перезавантаження сторінки. Якщо на день вже є інша STAVBA чи інший план, операція блокується цілком.</p>
    </section>}

    {activeTab === 'timesheet' && <section className="rw-section" aria-labelledby="rw-timesheet"><div className="rw-section-title"><h2 id="rw-timesheet">Фактичний табель</h2><small>План / повідомлено / підтверджено</small></div>
      {outstandingPending.length > 0 && <div className="rw-approval"><div><strong>{outstandingPending.length} змін на перевірці · {formatHours(outstandingPending.reduce((s, row) => s + (row.actualHours ?? 0), 0))} год</strong><small>Відмітки власника — не GPS. Підтвердження змінює тільки демодані.</small></div><button type="button" className="rw-primary" onClick={() => { setShifts(current => approvePending(current, outstandingPending.map(s => s.id))); setMessage('ДЕМО: записи підтверджено. Перераховано години й нарахування.') }}>ПІДТВЕРДИТИ · ДЕМО</button></div>}
      <div className="rw-table-wrap"><table><thead><tr><th>Дата</th><th>STAVBA</th><th>Працівник</th><th>План, год</th><th>Факт, год</th><th>Статус</th></tr></thead><tbody>{periodShifts.length ? periodShifts.map(row => <tr key={row.id}><td>{row.date}</td><td>{row.projectId}</td><td>{workerName(workerById.get(row.workerId))}</td><td>{row.plannedHours ?? '—'}</td><td>{row.actualHours ?? '—'}</td><td>{row.status === 'PENDING' ? 'На перевірці' : row.status === 'APPROVED' ? 'Підтверджено' : 'Заплановано'}</td></tr>) : <tr><td colSpan={6}>Немає змін у вибраному періоді.</td></tr>}</tbody></table></div>
    </section>}

    {activeTab === 'payroll' && <section className="rw-section" aria-labelledby="rw-payroll"><div className="rw-section-title"><h2 id="rw-payroll">Рух коштів · зарплата</h2><small>Аванси, зарплати й доплати не тотожні нарахуванням</small></div><div className="rw-money-summary"><div><small>Нараховано · {month}</small><strong>{monthSummary.missingRate ? 'Неповно' : formatMoney(monthSummary.approvedAccrualCZK)}</strong></div><div><small>Оплачено за {month}</small><strong>{formatMoney(currentMonthPaid)}</strong></div><div><small>Баланс {month}</small><strong>{monthSummary.missingRate ? '—' : formatMoney(monthSummary.approvedAccrualCZK - currentMonthPaid)}</strong><small>Може бути від’ємним через аванси</small></div></div>
      <div className="rw-payment-actions"><button type="button" className="rw-secondary" onClick={() => setShowPaymentForm(v => !v)}>{showPaymentForm ? 'ЗАКРИТИ ФОРМУ' : '+ ДОДАТИ ОПЕРАЦІЮ · ДЕМО'}</button></div>
      {showPaymentForm && <form className="rw-payment-form" onSubmit={addPayment}><label>Працівник<select value={payWorkerId} onChange={e => setPayWorkerId(e.target.value)}>{workers.map(w => <option value={w.id} key={w.id}>{workerName(w)}</option>)}</select></label><label>Тип<select value={payType} onChange={e => setPayType(e.target.value as PaymentType)}>{(Object.keys(paymentLabel) as PaymentType[]).map(t => <option value={t} key={t}>{paymentLabel[t]}</option>)}</select></label><label>Місяць<input type="month" value={payPeriod} onChange={e => setPayPeriod(e.target.value)} /></label><label>Сума Kč<input type="number" min="0.01" step="0.01" value={payAmount} onChange={e => { setPayAmount(e.target.value); setPayError('') }} /></label><button className="rw-primary" type="submit">ЗБЕРЕГТИ ЯК ОЧІКУЄ</button>{payError && <p className="rw-error" role="alert">{payError}</p>}</form>}
      <div className="rw-table-wrap"><table><thead><tr><th>Дата</th><th>Працівник</th><th>Операція</th><th>Місяць</th><th>Сума</th><th>Стан</th></tr></thead><tbody>{periodPayments.length ? periodPayments.map(row => <tr key={row.id}><td>{row.date}</td><td>{workerName(workerById.get(row.workerId))}</td><td>{paymentLabel[row.type]}</td><td>{row.payPeriod}</td><td>{formatMoney(row.amountCZK)}</td><td>{row.status === 'CONFIRMED' ? 'ДЕМО · підтверджено' : <button type="button" className="rw-table-action" onClick={() => { setPayments(current => current.map(p => p.id === row.id && p.status === 'PENDING' ? { ...p, status: 'CONFIRMED' } : p)); setMessage('ДЕМО: статус операції змінено, реального переказу не було.') }}>ПІДТВЕРДИТИ · ДЕМО</button>}</td></tr>) : <tr><td colSpan={6}>Немає платежів у вибраному періоді.</td></tr>}</tbody></table></div>
    </section>}

    {activeTab === 'workerDemo' && <section className="rw-section" aria-labelledby="rw-worker-mini"><div className="rw-section-title"><h2 id="rw-worker-mini">Мініап працівника · демонстрація</h2><small>Прототип особистого кабінету, не авторизована сесія</small></div><div className="rw-miniapp"><div className="rw-miniapp-top"><label htmlFor="rw-employee-select">Переглянути як працівник (ДЕМО)</label><select id="rw-employee-select" value={selectedWorkerId} onChange={e => { setSelectedWorkerId(e.target.value); setClockNotice('Геолокація не збирається.'); }}>
      {workers.map(w => <option value={w.id} key={w.id}>{workerName(w)}</option>)}</select></div>
      <div className="rw-miniapp-stats"><div><strong>{formatHours(employeeApprovedHours)} год</strong><small>Мої підтверджені години</small></div><div><strong>{employeeAccrual === null ? 'Ставка відсутня' : formatMoney(employeeAccrual)}</strong><small>Моє нарахування · {month}</small></div><div><strong>{employeeAccrual === null ? '—' : formatMoney(employeeAccrual - employeePaid)}</strong><small>Баланс за {month}</small></div></div>
      <p>Мій наступний графік: <strong>{employeeNext ? `${employeeNext.date} · ${employeeNext.projectId} · ${employeeNext.plannedHours} год` : 'Немає запланованих змін'}</strong></p>
      <div className="rw-clock-actions"><button type="button" className="rw-primary" onClick={() => {
        if (clockStart === null) { setClockStart(Date.now()); setClockWorkerId(selectedWorkerId); setClockNotice('ДЕМО: старт зафіксовано лише в стані React, без GPS і БД.'); return }
        if (clockWorkerId !== selectedWorkerId) { setClockNotice('Спочатку завершіть розпочату демонстраційну зміну.'); return }
        const elapsedMinutes = Math.floor((Date.now() - clockStart) / 60000)
        setClockStart(null); setClockWorkerId(null)
        setClockNotice(`ДЕМО: завершено після ${elapsedMinutes} хв. Дані не збережено в табелі чи зарплаті.`)
      }}>{running ? 'ЗАВЕРШИТИ ЗМІНУ' : 'ПОЧАТИ ЗМІНУ'}</button><span className="rw-pill">{running ? 'ЗМІНА ТРИВАЄ · ДЕМО' : 'БЕЗ АКТИВНОЇ ЗМІНИ'}</span></div>
      <p className="rw-mini-note" role="status">{clockNotice}</p><p className="rw-mini-note">У production потрібні авторизація конкретного працівника, окремий доступ до своїх даних, явний дозвіл на геолокацію та затвердження табеля.</p></div>
    </section>}
    <footer className="rw-footer">ПРИЗНАЧЕННЯ: React UI з контрольованими тестовими даними. Перезавантаження скидає всі зміни. Ні Supabase, ні Telegram, ні реальні платежі тут не задіяні.</footer>
    {showModal && <WorkerModal onClose={() => setShowModal(false)} onCreate={createWorker} />}
  </div>
}
