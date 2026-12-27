/* Example month for the payroll screen ("Показати на прикладі"): shown, never saved. Four people, one of each form,
   on two objects, Mon–Fri up to the given day, so a new owner sees what the screen does before entering anyone. */
import type { PayMember, Worklog } from './payrollMonth'
import { monthEnd } from './payrollMonth'

export const DEMO_PROJECTS: [string, string][] = [['demo-p1', 'Приклад · Ванна, Прага 4'], ['demo-p2', 'Приклад · Квартира, Kladno']]
export const DEMO_MEMBERS: PayMember[] = [
  { id: 'demo-a', name: 'Олег (приклад)', engagement: 'dpp', tax_declaration: true, hourly_rate_cents: 25000, active: true },
  { id: 'demo-b', name: 'Іван (приклад)', engagement: 'osvc', tax_declaration: false, hourly_rate_cents: 45000, active: true },
  { id: 'demo-c', name: 'Василь (приклад)', engagement: 'hpp', tax_declaration: true, hourly_rate_cents: 28000, active: true },
  { id: 'demo-d', name: 'Петро (приклад)', engagement: 'fuska', tax_declaration: false, hourly_rate_cents: 30000, active: true },
]
const PLAN: [string, number, string, number][] = [['demo-a', 6, 'demo-p1', 7], ['demo-b', 9, 'demo-p2', 20], ['demo-c', 8, 'demo-p2', 22], ['demo-d', 6, 'demo-p1', 3]]

export function demoMonth(month: string, today: string): Worklog[] {
  const last = today.slice(0, 7) === month.slice(0, 7) ? today : monthEnd(month)
  const days: string[] = []
  for (let d = new Date(month + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= last; d.setUTCDate(d.getUTCDate() + 1)) {
    const wd = d.getUTCDay(); if (wd !== 0 && wd !== 6) days.push(d.toISOString().slice(0, 10))
  }
  return PLAN.flatMap(([member_id, hours, project_id, max]) => days.slice(0, max).map((work_date) => ({ id: member_id + work_date, member_id, project_id, work_date, hours, rate_cents: null, source: 'plan' as const })))
}
