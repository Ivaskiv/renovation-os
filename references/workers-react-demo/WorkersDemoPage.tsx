import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  approvePending, normalize, paymentPeriodTotals, periodIncludes, summarize, validateNewWorker,
  type DemoPayment, type DemoShift, type DemoWorker, type PaymentType, type Period, type WorkerType,
} from './workersDemoLogic'
import {
  demoBrigades, demoPayments, demoProjects, demoShifts, demoSpecializations, demoWorkers,
} from './workersDemoData'
import './WorkersDemoPage.css'

const anchor = '2026-11-20'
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
  const [payments, setPayments] = useState<DemoPayment[]>(() => [...demoPayments])
  const [period, setPeriod] = useState<Period>('week')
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
  const summary = useMemo(() => summarize(workers, shifts, payments, period), [workers, shifts, payments, period])
  const periodShifts = useMemo(() => shifts.filter(s => periodIncludes(s.date, period)), [shifts, period])
  const periodPayments = useMemo(() => payments.filter(p => periodIncludes(p.date, period)), [payments, period])
  const outstandingPending = periodShifts.filter(s => s.status === 'PENDING')
  const visibleWorkers = workers.filter(worker => {
    const specialty = specialtyByCode.get(worker.primarySpecializationId)
    const words = [worker.firstName, worker.lastName, specialty?.nameUk, specialty?.nameCs].join(' ')
    return (filter === 'all' || filter === worker.type) && normalize(words).includes(normalize(query))
  })
  const selectedWorker = workerById.get(selectedWorkerId)
  const monthShifts = shifts.filter(s => s.date.startsWith('2026-11'))
  const monthSummary = summarize(workers, monthShifts, payments, 'month')
  const monthPayments = paymentPeriodTotals(payments, '2026-11')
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
    setPayments(current => [...current, { id: `payment-new-${Date.now()}`, workerId: payWorkerId, date: anchor, payPeriod, type: payType, amountCZK: amount, status: 'PENDING', source: 'SYNTHETIC_DEMO' }])
    setPayAmount('')
    setPayError('')
    setShowPaymentForm(false)
    setMessage('Створено ДЕМО-операцію зі статусом «Очікує»; гроші не переказано.')
  }
  const employeeShifts = shifts.filter(s => s.workerId === selectedWorkerId && s.date.startsWith('2026-11'))
  const employeeApprovedHours = employeeShifts.filter(s => s.status === 'APPROVED').reduce((sum, s) => sum + (s.actualHours ?? 0), 0)
  const employeeAccrual = selectedWorker?.rateCZK == null ? null : employeeApprovedHours * selectedWorker.rateCZK
  const employeePaid = payments.filter(p => p.workerId === selectedWorkerId && p.payPeriod === '2026-11' && p.status === 'CONFIRMED').reduce((sum, p) => sum + p.amountCZK, 0)
  const employeeNext = shifts.find(s => s.workerId === selectedWorkerId && s.status === 'PLANNED' && s.date >= anchor)
  const running = clockStart !== null && clockWorkerId === selectedWorkerId

  return <div className="rw-page">
    <header className="rw-header">
      <div><h1>Працівники</h1><p>Постійні працівники та бригадники · спеціалізація · графік · табель · виплати</p></div>
      <button className="rw-primary" type="button" onClick={() => setShowModal(true)}>+ ДОДАТИ ПРАЦІВНИКА</button>
    </header>
    <p className="rw-demo-note" role="note"><span className="rw-dot" />ДЕМО · 5 імен і ставок взято з Excel власника; спеціалізації, типи, зміни та платежі — демонстраційні. Без запису в БД чи геолокації.</p>
    {message && <p className="rw-alert" role="status">{message} <button type="button" onClick={() => setMessage('')} aria-label="Закрити повідомлення">×</button></p>}

    <div className="rw-period-bar"><div><strong>Показники команди</strong><small>Зріз на 20.11.2026 · часова зона Europe/Prague</small></div><div role="group" className="rw-filters" aria-label="Період">{(['day', 'week', 'month'] as const).map(p => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>{p === 'day' ? 'ДЕНЬ' : p === 'week' ? 'ТИЖДЕНЬ' : 'МІСЯЦЬ'}</button>)}</div></div>
    <div className="rw-kpis">
      {[
        ['Працівників', workers.length, `${workers.filter(w => w.type === 'PERMANENT').length} постійних · ${workers.filter(w => w.type === 'BRIGADE').length} бригадників`],
        ['Запланованих змін', summary.plannedShifts, 'План окремо від факту'],
        ['Повідомлено годин', `${formatHours(summary.reportedHours)} год`, 'Без геопідтвердження'],
        ['Підтверджено годин', `${formatHours(summary.approvedHours)} год`, 'Для нарахування'],
        ['Нараховано', summary.missingRate ? 'Неповно' : formatMoney(summary.approvedAccrualCZK), 'Лише підтверджені години'],
        ['Виплачено', formatMoney(summary.paidInPeriodCZK), 'За датою демо-платежів'],
      ].map(([label, value, details]) => <div className="rw-kpi" key={label}><strong>{value}</strong><span>{label}</span><small>{details}</small></div>)}
    </div>

    <section className="rw-section" aria-labelledby="rw-projects"><div className="rw-section-title"><h2 id="rw-projects">Об’єкти · команда і години</h2><small>Тільки кадрові показники відповідної STAVBA</small></div>
      <div className="rw-projects">{demoProjects.map(project => {
        const projectRows = periodShifts.filter(s => s.projectId === project)
        const projectSummary = summarize(workers, shifts, payments, period, anchor, project)
        const people = [...new Set(projectRows.map(s => s.workerId))]
        return <article className="rw-project" key={project}><h3>{project}</h3><div className="rw-project-grid"><div><strong>{people.length}</strong><small>Працівників</small></div><div><strong>{formatHours(projectSummary.reportedHours)} год</strong><small>Повідомлено</small></div><div><strong>{formatHours(projectSummary.approvedHours)} год</strong><small>Підтверджено</small></div><div><strong>{projectSummary.missingRate ? 'Неповно' : formatMoney(projectSummary.approvedAccrualCZK)}</strong><small>Нарахування</small></div></div><p>{people.length ? people.map(id => workerName(workerById.get(id))).join(' · ') : 'У вибраному періоді немає змін.'}</p></article>
      })}</div>
    </section>

    <section className="rw-section rw-worker-list" aria-label="Список працівників"><div className="rw-toolbar"><strong>Список працівників</strong><input value={query} onChange={e => setQuery(e.target.value)} type="search" aria-label="Пошук працівників" placeholder="Ім’я або спеціалізація" /></div><div className="rw-filters rw-list-filters" role="group" aria-label="Тип працівника">{([['all', 'УСІ'], ['PERMANENT', 'ПОСТІЙНІ'], ['BRIGADE', 'БРИГАДНИКИ']] as const).map(([key, label]) => <button type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} key={key}>{label}</button>)}</div>
      {visibleWorkers.length ? visibleWorkers.map(worker => { const spec = specialtyByCode.get(worker.primarySpecializationId); return <article className="rw-person" key={worker.id}><div className="rw-avatar">{worker.firstName[0]?.toUpperCase()}</div><div className="rw-person-main"><strong>{workerName(worker)}</strong><small>{spec ? `${spec.nameUk} · ${spec.nameCs}` : 'Спеціалізація не вибрана'} <i>· ДЕМО</i></small><small>{worker.rateCZK === null ? 'Ставку не вказано' : `${formatMoney(worker.rateCZK)}/год · історичне значення Excel`}</small></div><div className="rw-person-right"><span>{typeLabel(worker.type)}</span>{worker.brigadeId && <small>Бригада · ДЕМО</small>}</div></article> }) : <p className="rw-empty">За цими параметрами працівників немає.</p>}
    </section>

    <section className="rw-section" aria-labelledby="rw-timesheet"><div className="rw-section-title"><h2 id="rw-timesheet">Графік і табель</h2><small>План / повідомлено / підтверджено</small></div>
      {outstandingPending.length > 0 && <div className="rw-approval"><div><strong>{outstandingPending.length} змін на перевірці · {formatHours(outstandingPending.reduce((s, row) => s + (row.actualHours ?? 0), 0))} год</strong><small>Відмітки власника — не GPS. Підтвердження змінює тільки демодані.</small></div><button type="button" className="rw-primary" onClick={() => { setShifts(current => approvePending(current, outstandingPending.map(s => s.id))); setMessage('ДЕМО: записи підтверджено. Перераховано години й нарахування.') }}>ПІДТВЕРДИТИ · ДЕМО</button></div>}
      <div className="rw-table-wrap"><table><thead><tr><th>Дата</th><th>STAVBA</th><th>Працівник</th><th>План, год</th><th>Факт, год</th><th>Статус</th></tr></thead><tbody>{periodShifts.length ? periodShifts.map(row => <tr key={row.id}><td>{row.date}</td><td>{row.projectId}</td><td>{workerName(workerById.get(row.workerId))}</td><td>{row.plannedHours ?? '—'}</td><td>{row.actualHours ?? '—'}</td><td>{row.status === 'PENDING' ? 'На перевірці' : row.status === 'APPROVED' ? 'Підтверджено' : 'Заплановано'}</td></tr>) : <tr><td colSpan={6}>Немає змін у вибраному періоді.</td></tr>}</tbody></table></div>
    </section>

    <section className="rw-section" aria-labelledby="rw-payroll"><div className="rw-section-title"><h2 id="rw-payroll">Рух коштів · зарплата</h2><small>Аванси, зарплати й доплати не тотожні нарахуванням</small></div><div className="rw-money-summary"><div><small>Нараховано · листопад</small><strong>{monthSummary.missingRate ? 'Неповно' : formatMoney(monthSummary.approvedAccrualCZK)}</strong></div><div><small>Оплачено за листопад</small><strong>{formatMoney(currentMonthPaid)}</strong></div><div><small>Баланс листопада</small><strong>{monthSummary.missingRate ? '—' : formatMoney(monthSummary.approvedAccrualCZK - currentMonthPaid)}</strong><small>Може бути від’ємним через аванси</small></div></div>
      <div className="rw-payment-actions"><button type="button" className="rw-secondary" onClick={() => setShowPaymentForm(v => !v)}>{showPaymentForm ? 'ЗАКРИТИ ФОРМУ' : '+ ДОДАТИ ОПЕРАЦІЮ · ДЕМО'}</button></div>
      {showPaymentForm && <form className="rw-payment-form" onSubmit={addPayment}><label>Працівник<select value={payWorkerId} onChange={e => setPayWorkerId(e.target.value)}>{workers.map(w => <option value={w.id} key={w.id}>{workerName(w)}</option>)}</select></label><label>Тип<select value={payType} onChange={e => setPayType(e.target.value as PaymentType)}>{(Object.keys(paymentLabel) as PaymentType[]).map(t => <option value={t} key={t}>{paymentLabel[t]}</option>)}</select></label><label>Місяць<input type="month" value={payPeriod} onChange={e => setPayPeriod(e.target.value)} /></label><label>Сума Kč<input type="number" min="0.01" step="0.01" value={payAmount} onChange={e => { setPayAmount(e.target.value); setPayError('') }} /></label><button className="rw-primary" type="submit">ЗБЕРЕГТИ ЯК ОЧІКУЄ</button>{payError && <p className="rw-error" role="alert">{payError}</p>}</form>}
      <div className="rw-table-wrap"><table><thead><tr><th>Дата</th><th>Працівник</th><th>Операція</th><th>Місяць</th><th>Сума</th><th>Стан</th></tr></thead><tbody>{periodPayments.length ? periodPayments.map(row => <tr key={row.id}><td>{row.date}</td><td>{workerName(workerById.get(row.workerId))}</td><td>{paymentLabel[row.type]}</td><td>{row.payPeriod}</td><td>{formatMoney(row.amountCZK)}</td><td>{row.status === 'CONFIRMED' ? 'ДЕМО · підтверджено' : <button type="button" className="rw-table-action" onClick={() => { setPayments(current => current.map(p => p.id === row.id && p.status === 'PENDING' ? { ...p, status: 'CONFIRMED' } : p)); setMessage('ДЕМО: статус операції змінено, реального переказу не було.') }}>ПІДТВЕРДИТИ · ДЕМО</button>}</td></tr>) : <tr><td colSpan={6}>Немає платежів у вибраному періоді.</td></tr>}</tbody></table></div>
    </section>

    <section className="rw-section" aria-labelledby="rw-worker-mini"><div className="rw-section-title"><h2 id="rw-worker-mini">Мініап працівника · демонстрація</h2><small>Прототип особистого кабінету, не авторизована сесія</small></div><div className="rw-miniapp"><div className="rw-miniapp-top"><label htmlFor="rw-employee-select">Переглянути як працівник (ДЕМО)</label><select id="rw-employee-select" value={selectedWorkerId} onChange={e => { setSelectedWorkerId(e.target.value); setClockNotice('Геолокація не збирається.'); }}>
      {workers.map(w => <option value={w.id} key={w.id}>{workerName(w)}</option>)}</select></div>
      <div className="rw-miniapp-stats"><div><strong>{formatHours(employeeApprovedHours)} год</strong><small>Мої підтверджені години</small></div><div><strong>{employeeAccrual === null ? 'Ставка відсутня' : formatMoney(employeeAccrual)}</strong><small>Моє нарахування · 11/2026</small></div><div><strong>{employeeAccrual === null ? '—' : formatMoney(employeeAccrual - employeePaid)}</strong><small>Баланс за листопад</small></div></div>
      <p>Мій наступний графік: <strong>{employeeNext ? `${employeeNext.date} · ${employeeNext.projectId} · ${employeeNext.plannedHours} год` : 'Немає запланованих змін'}</strong></p>
      <div className="rw-clock-actions"><button type="button" className="rw-primary" onClick={() => {
        if (clockStart === null) { setClockStart(Date.now()); setClockWorkerId(selectedWorkerId); setClockNotice('ДЕМО: старт зафіксовано лише в стані React, без GPS і БД.'); return }
        if (clockWorkerId !== selectedWorkerId) { setClockNotice('Спочатку завершіть розпочату демонстраційну зміну.'); return }
        const elapsedMinutes = Math.floor((Date.now() - clockStart) / 60000)
        setClockStart(null); setClockWorkerId(null)
        setClockNotice(`ДЕМО: завершено після ${elapsedMinutes} хв. Дані не збережено в табелі чи зарплаті.`)
      }}>{running ? 'ЗАВЕРШИТИ ЗМІНУ' : 'ПОЧАТИ ЗМІНУ'}</button><span className="rw-pill">{running ? 'ЗМІНА ТРИВАЄ · ДЕМО' : 'БЕЗ АКТИВНОЇ ЗМІНИ'}</span></div>
      <p className="rw-mini-note" role="status">{clockNotice}</p><p className="rw-mini-note">У production потрібні авторизація конкретного працівника, окремий доступ до своїх даних, явний дозвіл на геолокацію та затвердження табеля.</p></div>
    </section>
    <footer className="rw-footer">ПРИЗНАЧЕННЯ: React UI з контрольованими тестовими даними. Перезавантаження скидає всі зміни. Ні Supabase, ні Telegram, ні реальні платежі тут не задіяні.</footer>
    {showModal && <WorkerModal onClose={() => setShowModal(false)} onCreate={createWorker} />}
  </div>
}
