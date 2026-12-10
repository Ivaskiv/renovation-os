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
