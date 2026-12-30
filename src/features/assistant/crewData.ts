/* ASSISTANT-02: reads crew, hours, payouts and the coming week for Рулетка's facts (same data as «Фінанси та виплати»
   and «Бригада і графік»; RLS keeps it to the owner's company). Calculations stay in src/domain. */
import type { createClient } from '@supabase/supabase-js'
import { monthEnd, payLines, shiftMonth, type MonthStatus, type PayMember, type Payout, type Worklog } from '../../domain/payrollMonth'
import { DEFAULT_TRAVEL_POLICY, parseTravelPolicy } from '../../domain/travel'
import { crewFacts, type ScheduleDay } from '../../domain/assistantFacts'
import { inMode } from '../../app/demoMode'

type Client = ReturnType<typeof createClient>
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

export async function loadCrewFacts(client: Client, tenantId: string, today: string, demo: boolean) {
  const month = today.slice(0, 7) + '-01', prev = shiftMonth(month, -1), weekEnd = addDays(today, 6)
  const [m, p, w, pm, ts, po, a] = await Promise.all([
    client.from('crew_members').select('id,name,engagement,tax_declaration,hourly_rate_cents,active').eq('tenant_id', tenantId),
    client.from('projects').select('id,name,work_status,archived_at').eq('tenant_id', tenantId),
    client.from('crew_worklogs').select('member_id,project_id,work_date,hours,rate_cents').eq('tenant_id', tenantId).gte('work_date', prev).lte('work_date', monthEnd(month)),
    client.from('payroll_months').select('month,status').eq('tenant_id', tenantId).in('month', [month, prev]),
    client.from('tenant_payroll_settings').select('travel').eq('tenant_id', tenantId).maybeSingle(),
    client.from('crew_payouts').select('member_id,month,kind,amount_cents,paid_on').eq('tenant_id', tenantId).in('month', [month, prev]),
    client.from('crew_assignments').select('member_id,project_id,work_date').eq('tenant_id', tenantId).gte('work_date', today).lte('work_date', weekEnd),
  ])
  if (m.error || p.error || w.error) return null
  const members = ((m.data ?? []) as PayMember[]).filter(x => inMode(x.name, demo))
  const projects = ((p.data ?? []) as { id: string; name: string; work_status?: string; archived_at?: string | null }[]).filter(x => inMode(x.name, demo))
  const ids = new Set(members.map(x => x.id)), names = new Map(projects.map(x => [x.id, x.name]))
  const ok = (x: { member_id: string; project_id: string | null }) => ids.has(x.member_id) && (!x.project_id || names.has(x.project_id))
  const logs = ((w.data ?? []) as Worklog[]).filter(ok), payouts = po.error ? [] : ((po.data ?? []) as Payout[]).filter(x => ids.has(x.member_id))
  const policy = ts.error ? DEFAULT_TRAVEL_POLICY : parseTravelPolicy((ts.data as { travel?: unknown } | null)?.travel)
  const statusOf = (mo: string) => (((pm.data ?? []) as { month: string; status: MonthStatus }[]).find(r => r.month === mo)?.status ?? 'draft')
  const who = new Map(members.map(x => [x.id, x.name]))
  const byDay = new Map<string, ScheduleDay>()
  for (const x of ((a.data ?? []) as { member_id: string; project_id: string; work_date: string }[]).filter(ok)) {
    const k = x.work_date + '|' + x.project_id, d = byDay.get(k) ?? { date: x.work_date, project: names.get(x.project_id) ?? '?', people: [] }
    d.people.push(who.get(x.member_id) ?? '?'); byDay.set(k, d)
  }
  return crewFacts({ month, status: statusOf(month), lines: payLines(month, members, logs, policy, payouts),
    prevMonth: prev, prevStatus: statusOf(prev), prevLines: payLines(prev, members, logs, policy, payouts),
    week: [...byDay.values()].sort((x, y) => x.date.localeCompare(y.date) || x.project.localeCompare(y.project)),
    activeProjects: projects.filter(x => x.work_status === 'in_progress' && !x.archived_at).map(x => x.name) })
}
