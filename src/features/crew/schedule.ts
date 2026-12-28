/* Crew schedule rules (CREW-01). Pure functions: one person, one object per day; signals for the owner. */
export type CrewMember = { id: string; name: string; trade: string | null; phone: string | null; active: boolean; contact_channel?: 'telegram' | 'whatsapp' | null; telegram_linked_at?: string | null; under_18?: boolean; tax_declaration?: boolean; work_facts?: unknown; equipment?: unknown } & Partial<import('../../domain/crew').CrewProfile>
export type Assignment = { id: string; member_id: string; project_id: string; work_date: string; note: string | null }
export type ScheduleProject = { id: string; name: string; estimate_status: string; work_status: string; requested_start_date: string | null; requested_end_date: string | null; project_address?: string | null }
export type Signal = { kind: 'no_crew' | 'not_approved' | 'finished' | 'idle'; date: string; projectId?: string; memberId?: string; text: string }

export function isoDay(date: Date): string {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')
}
export function weekDays(start: Date): string[] {
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return isoDay(d) })
}
/* Working week Mon–Sat (TZ: crew schedule Mon–Sat); only Sunday is off. */
export const isWorkday = (iso: string) => new Date(iso + 'T12:00:00').getDay() !== 0

/* Objects that can take people: approved estimate and not finished. */
export function plannable(projects: ScheduleProject[]): ScheduleProject[] {
  return projects.filter(p => p.estimate_status === 'approved' && p.work_status !== 'finished')
}

export function cellOf(assignments: Assignment[], memberId: string, day: string): Assignment | undefined {
  return assignments.find(a => a.member_id === memberId && a.work_date === day)
}

/* People per object per day, for the object rows of the week. */
export function headcount(assignments: Assignment[], projectId: string, day: string): number {
  return assignments.filter(a => a.project_id === projectId && a.work_date === day).length
}

/* Owner signals for the given days (today and later only: the past is a timesheet, not a plan). */
export function scheduleSignals(days: string[], today: string, members: CrewMember[], projects: ScheduleProject[], assignments: Assignment[]): Signal[] {
  const out: Signal[] = []
  const byId = new Map(projects.map(p => [p.id, p]))
  for (const day of days) {
    if (day < today || !isWorkday(day)) continue
    for (const p of projects) {
      if (p.work_status !== 'in_progress') continue
      if (p.requested_end_date && day > p.requested_end_date) continue
      if (headcount(assignments, p.id, day) === 0) out.push({ kind: 'no_crew', date: day, projectId: p.id, text: p.name + ': нікого не призначено' })
    }
    for (const a of assignments.filter(x => x.work_date === day)) {
      const p = byId.get(a.project_id)
      if (!p) continue
      const who = members.find(m => m.id === a.member_id)?.name ?? 'Працівник'
      if (p.work_status === 'finished') out.push({ kind: 'finished', date: day, projectId: p.id, memberId: a.member_id, text: who + ' на завершеному об\'єкті «' + p.name + '»' })
      else if (p.estimate_status !== 'approved') out.push({ kind: 'not_approved', date: day, projectId: p.id, memberId: a.member_id, text: who + ' на непогодженому об\'єкті «' + p.name + '»' })
    }
    const busy = new Set(assignments.filter(x => x.work_date === day).map(x => x.member_id))
    const idle = members.filter(m => m.active && !busy.has(m.id))
    if (idle.length && projects.some(p => p.work_status === 'in_progress')) out.push({ kind: 'idle', date: day, text: 'Без роботи: ' + idle.map(m => m.name).join(', ') })
  }
  return out
}

/* Copy last week's plan onto this week, skipping cells already filled and objects no longer plannable. */
export function copyWeek(previous: Assignment[], fromDays: string[], toDays: string[], current: Assignment[], allowed: Set<string>): { member_id: string; project_id: string; work_date: string }[] {
  const out: { member_id: string; project_id: string; work_date: string }[] = []
  fromDays.forEach((from, i) => {
    for (const a of previous.filter(x => x.work_date === from)) {
      if (!allowed.has(a.project_id) || cellOf(current, a.member_id, toDays[i])) continue
      out.push({ member_id: a.member_id, project_id: a.project_id, work_date: toDays[i] })
    }
  })
  return out
}
