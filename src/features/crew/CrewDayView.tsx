/* Phone view of the week schedule: one day at a time, people as a list with a large object picker.
   Same data and the same setCell as the week table; only the layout differs. */
import { useState } from 'react'
import { headcount, isWorkday, type Assignment, type CrewMember, type ScheduleProject } from './schedule'

type Props = {
  days: string[]; today: string; weekdayNames: string[]; short: (iso: string) => string
  members: CrewMember[]; assignments: Assignment[]; open: ScheduleProject[]; byProject: Map<string, ScheduleProject>
  colors: Map<string, string>; busy: boolean; setCell: (m: CrewMember, day: string, projectId: string) => void
}

export function CrewDayView({ days, today, weekdayNames, short, members, assignments, open, byProject, colors, busy, setCell }: Props) {
  const fallback = days.includes(today) ? today : days.find(isWorkday) ?? days[0]
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked && days.includes(picked) ? picked : fallback
  const dayAssignments = assignments.filter(a => a.work_date === day)
  const sites = [...new Set(dayAssignments.map(a => a.project_id))].map(id => byProject.get(id)).filter((p): p is ScheduleProject => !!p)

  return <div className="cs-day">
    <div className="cs-day-tabs" role="tablist" aria-label="День тижня">
      {days.map((d, i) => { const n = assignments.filter(a => a.work_date === d).length
        return <button key={d} type="button" role="tab" aria-selected={d === day} className={(d === today ? 'today ' : '') + (isWorkday(d) ? '' : 'off')} onClick={() => setPicked(d)}>
          <b>{weekdayNames[i]}</b><small>{short(d)}</small><i>{n || ''}</i></button> })}
    </div>
    {sites.length > 0 && <ul className="cs-day-sites">{sites.map(p => <li key={p.id} style={{ borderLeftColor: colors.get(p.id) }}><span>{p.name}</span><b>{headcount(assignments, p.id, day)}</b></li>)}</ul>}
    <ul className="cs-day-people">
      {members.map(m => { const a = dayAssignments.find(x => x.member_id === m.id), p = a ? byProject.get(a.project_id) : undefined
        const bad = p && (p.work_status === 'finished' || p.estimate_status !== 'approved')
        return <li key={m.id} className={(m.active ? '' : 'inactive ') + (bad ? 'bad' : '')} style={p ? { borderLeftColor: colors.get(p.id) } : undefined}>
          <span><b>{m.name}</b>{m.trade && <small>{m.trade}</small>}</span>
          <select aria-label={m.name + ', ' + short(day)} value={a?.project_id ?? ''} disabled={busy || !m.active} onChange={e => setCell(m, day, e.target.value)}>
            <option value="">— не призначено —</option>{(p && !open.some(o => o.id === p.id) ? [p, ...open] : open).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        </li> })}
    </ul>
  </div>
}
