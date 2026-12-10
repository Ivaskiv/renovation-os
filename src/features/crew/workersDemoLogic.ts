export type WorkerType = 'PERMANENT' | 'BRIGADE'
export type ShiftStatus = 'PLANNED' | 'PENDING' | 'APPROVED'
export type PaymentType = 'ADVANCE' | 'SALARY' | 'PREVIOUS_MONTH_TOP_UP'
export type PaymentStatus = 'CONFIRMED' | 'PENDING'
export type Period = 'day' | 'week' | 'month'

export interface Specialization {
  code: string
  nameCs: string
  nameUk: string
  approvalStatus: 'DRAFT' | 'APPROVED'
}

export interface DemoWorker {
  id: string
  firstName: string
  lastName: string
  type: WorkerType
  primarySpecializationId: string
  brigadeId: string | null
  rateCZK: number | null
  additionalSpecializationIds?: string[]
  source: string
  sourceProvenance: string
}

export interface DemoShift {
  id: string
  workerId: string
  projectId: string
  date: string
  plannedHours: number | null
  actualHours: number | null
  status: ShiftStatus
  origin: 'OWNER_DEMO' | 'SYNTHETIC_PLAN'
  startTime?: string
  endTime?: string
  breakMinutes?: number
}

export interface DemoPayment {
  id: string
  workerId: string
  date: string
  payPeriod: string
  type: PaymentType
  amountCZK: number
  status: PaymentStatus
  source: 'SYNTHETIC_DEMO'
}

export interface DemoSummary {
  reportedHours: number
  approvedHours: number
  plannedShifts: number
  pendingShifts: number
  approvedAccrualCZK: number
  missingRate: boolean
  paidInPeriodCZK: number
}

export const normalize = (text: string): string => text.trim().normalize('NFKC').toLocaleLowerCase('uk-UA')

export function periodIncludes(date: string, period: Period, anchor = '2026-11-20'): boolean {
  if (period === 'day') return date === anchor
  if (period === 'month') return date.slice(0, 7) === anchor.slice(0, 7)
  const start = new Date(`${anchor}T12:00:00Z`)
  const day = (start.getUTCDay() + 6) % 7
  start.setUTCDate(start.getUTCDate() - day)
  const end = new Date(start)
  end.setUTCDate(end.getUTCDate() + 6)
  const iso = (value: Date) => value.toISOString().slice(0, 10)
  return date >= iso(start) && date <= iso(end)
}

export function approvePending(shifts: DemoShift[], ids: string[]): DemoShift[] {
  const selected = new Set(ids)
  return shifts.map(shift => selected.has(shift.id) && shift.status === 'PENDING'
    ? { ...shift, status: 'APPROVED' }
    : shift)
}

export function summarize(
  workers: DemoWorker[], shifts: DemoShift[], payments: DemoPayment[], period: Period,
  anchor = '2026-11-20', projectId?: string,
): DemoSummary {
  const relevant = shifts.filter(shift => periodIncludes(shift.date, period, anchor) && (!projectId || shift.projectId === projectId))
  const workerById = new Map(workers.map(worker => [worker.id, worker]))
  let accrued = 0
  let missingRate = false
  for (const shift of relevant) {
    if (shift.status !== 'APPROVED' || shift.actualHours === null) continue
    const rate = workerById.get(shift.workerId)?.rateCZK
    if (rate == null) missingRate = true
    else accrued += rate * shift.actualHours
  }
  return {
    reportedHours: relevant.filter(shift => shift.actualHours !== null).reduce((total, shift) => total + (shift.actualHours ?? 0), 0),
    approvedHours: relevant.filter(shift => shift.status === 'APPROVED').reduce((total, shift) => total + (shift.actualHours ?? 0), 0),
    plannedShifts: relevant.filter(shift => shift.plannedHours !== null).length,
    pendingShifts: relevant.filter(shift => shift.status === 'PENDING').length,
    approvedAccrualCZK: accrued,
    missingRate,
    paidInPeriodCZK: projectId ? 0 : payments.filter(payment => payment.status === 'CONFIRMED' && periodIncludes(payment.date, period, anchor)).reduce((total, payment) => total + payment.amountCZK, 0),
  }
}

export function paymentPeriodTotals(payments: DemoPayment[], payPeriod: string) {
  const rows = payments.filter(p => p.status === 'CONFIRMED' && p.payPeriod === payPeriod)
  return {
    advances: rows.filter(p => p.type === 'ADVANCE').reduce((sum, p) => sum + p.amountCZK, 0),
    salaries: rows.filter(p => p.type === 'SALARY').reduce((sum, p) => sum + p.amountCZK, 0),
    topUps: rows.filter(p => p.type === 'PREVIOUS_MONTH_TOP_UP').reduce((sum, p) => sum + p.amountCZK, 0),
  }
}

export function validateNewWorker(value: {
  firstName: string; specialization: string; type: WorkerType; brigadeId: string;
  rateCZK: string; secondarySpecializations: string[]
}): string | null {
  if (!value.specialization) return 'Оберіть основну спеціалізацію.'
  if (!value.firstName.trim()) return 'Вкажіть ім’я.'
  if (value.type === 'BRIGADE' && !value.brigadeId) return 'Оберіть бригаду.'
  if (value.secondarySpecializations.includes(value.specialization)) return 'Основна спеціалізація не може дублюватися.'
  if (value.rateCZK.trim() && (!Number.isFinite(Number(value.rateCZK)) || Number(value.rateCZK) < 0)) return 'Ставка має бути невід’ємним числом.'
  return null
}

export interface ScheduleInput {
  projectId: string
  workerIds: string[]
  from: string
  to: string
  weekdays: number[] // ISO weekdays: Monday=1 ... Sunday=7
  startTime: string
  endTime: string
  breakMinutes: number
}

export interface SchedulePreview {
  error: string | null
  conflicts: string[]
  newRows: DemoShift[]
  attachPlans: Array<{ id: string; plannedHours: number; startTime: string; endTime: string; breakMinutes: number }>
  skipped: number
  totalHours: number
}

function parseIsoDay(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const parsed = new Date(`${date}T12:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? parsed : null
}

function parseClock(value: string): number | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

/** A reported or approved workday must not be changed when an owner creates a plan. */
export function previewSchedule(existing: DemoShift[], workers: DemoWorker[], projects: readonly string[], input: ScheduleInput): SchedulePreview {
  const empty = (error: string): SchedulePreview => ({ error, conflicts: [], newRows: [], attachPlans: [], skipped: 0, totalHours: 0 })
  if (!projects.includes(input.projectId)) return empty('Оберіть існуючий об’єкт.')
  const knownWorkers = new Set(workers.map(worker => worker.id))
  if (!input.workerIds.length || new Set(input.workerIds).size !== input.workerIds.length || input.workerIds.some(id => !knownWorkers.has(id))) return empty('Оберіть працівників із реєстру без повторів.')
  const start = parseIsoDay(input.from), end = parseIsoDay(input.to)
  if (!start || !end || start > end) return empty('Вкажіть правильний діапазон дат.')
  const days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1
  if (days > 31) return empty('За один раз можна запланувати максимум 31 день.')
  if (!input.weekdays.length || input.weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7)) return empty('Оберіть хоча б один день тижня.')
  const startMinute = parseClock(input.startTime), endMinute = parseClock(input.endTime)
  if (startMinute === null || endMinute === null || endMinute <= startMinute) return empty('Вкажіть коректний час початку та завершення в межах доби.')
  if (!Number.isInteger(input.breakMinutes) || input.breakMinutes < 0 || input.breakMinutes >= endMinute - startMinute) return empty('Перерва має бути меншою за тривалість зміни.')
  const hours = (endMinute - startMinute - input.breakMinutes) / 60
  if (hours > 16) return empty('Тривалість зміни не може перевищувати 16 годин.')

  const preview: SchedulePreview = { error: null, conflicts: [], newRows: [], attachPlans: [], skipped: 0, totalHours: 0 }
  const selectedDays = new Set(input.weekdays)
  for (let offset = 0; offset < days; offset++) {
    const date = new Date(start)
    date.setUTCDate(date.getUTCDate() + offset)
    const weekday = date.getUTCDay() || 7
    if (!selectedDays.has(weekday)) continue
    const dateIso = date.toISOString().slice(0, 10)
    for (const workerId of input.workerIds) {
      const found = existing.filter(shift => shift.workerId === workerId && shift.date === dateIso)
      if (found.length > 1 || found.some(shift => shift.projectId !== input.projectId)) {
        preview.conflicts.push(`${workerId} · ${dateIso}: уже зайнятий на іншому об’єкті або має кілька записів`)
        continue
      }
      const match = found[0]
      if (match && match.plannedHours !== null) {
        if (match.plannedHours !== hours || (match.startTime && match.startTime !== input.startTime) || (match.endTime && match.endTime !== input.endTime) || (match.breakMinutes != null && match.breakMinutes !== input.breakMinutes)) preview.conflicts.push(`${workerId} · ${dateIso}: наявний план відрізняється`)
        else preview.skipped++
        continue
      }
      if (match && match.status !== 'PENDING') {
        preview.conflicts.push(`${workerId} · ${dateIso}: наявний запис не очікує підтвердження`)
        continue
      }
      if (match) {
        preview.attachPlans.push({ id: match.id, plannedHours: hours, startTime: input.startTime, endTime: input.endTime, breakMinutes: input.breakMinutes })
      } else {
        preview.newRows.push({ id: `plan-${workerId}-${dateIso}`, workerId, projectId: input.projectId, date: dateIso, plannedHours: hours, actualHours: null, status: 'PLANNED', origin: 'SYNTHETIC_PLAN', startTime: input.startTime, endTime: input.endTime, breakMinutes: input.breakMinutes })
      }
      preview.totalHours += hours
    }
  }
  if (!preview.newRows.length && !preview.attachPlans.length && !preview.conflicts.length && !preview.skipped) return empty('У діапазоні немає вибраних днів тижня.')
  return preview
}

export function applySchedule(existing: DemoShift[], preview: SchedulePreview): DemoShift[] {
  if (preview.error || preview.conflicts.length) return existing
  const updates = new Map(preview.attachPlans.map(row => [row.id, row]))
  return existing.map(row => {
    const plan = updates.get(row.id)
    if (!plan || row.plannedHours !== null) return row
    return { ...row, plannedHours: plan.plannedHours, startTime: plan.startTime, endTime: plan.endTime, breakMinutes: plan.breakMinutes }
  }).concat(preview.newRows)
}
