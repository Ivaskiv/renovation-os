/* "Найкращий графік під строки": proposes who works where so every approved object meets its deadline,
   explains what to change when it cannot, and fills the empty cells of the next two weeks in one click. */
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { CrewMember, ScheduleProject } from './schedule'
import { adviceText, averageRate, cellsToApply, needState, PER_SITE_CHOICES, planAdvice, planSchedule, suggestDays, HOURS_PER_DAY, type NeedState, type PlanCell, type PlanProject } from '../../domain/schedulePlanner'
import type { WorkingEstimate } from '../estimates/types'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
type Props = { client: Client; tenantId: string; members: CrewMember[]; projects: ScheduleProject[]; today: string; version: unknown; busy: boolean; short: (iso: string) => string; onApply: (cells: PlanCell[], message: string) => void }
type Facts = { docs: Map<string, WorkingEstimate>; done: Map<string, number>; future: PlanCell[]; norms: Record<string, number> }
type Settings = { saturdays: boolean; maxPerSite: number; need: Record<string, string>; startNow: string[]; accepted: string[] }

const APPLY_DAYS = 14
const DEFAULTS: Settings = { saturdays: false, maxPerSite: 4, need: {}, startNow: [], accepted: [] }
const key = (tenantId: string) => 'ros-planner:' + tenantId
function readSettings(tenantId: string): Settings {
  try { const v = JSON.parse(localStorage.getItem(key(tenantId)) ?? 'null'); return v && typeof v === 'object' ? { ...DEFAULTS, ...v } : DEFAULTS } catch { return DEFAULTS }
}
const num = (s: string | undefined) => { const n = Number(String(s ?? '').replace(',', '.')); return s && Number.isFinite(n) && n >= 0 ? n : null }
const rows = async (q: PromiseLike<{ data: unknown; error: unknown }>) => { const r = await q; if (r.error) throw r.error; return (r.data ?? []) as Row[] }

export function SchedulePlanner({ client, tenantId, members, projects, today, version, busy, short, onApply }: Props) {
  const [facts, setFacts] = useState<Facts | null>(null)
  const [failed, setFailed] = useState(false)
  const [settings, setSettings] = useState<Settings>(() => readSettings(tenantId))
  const ids = projects.map(p => p.id).join(',')

  useEffect(() => {
    if (!ids) return
    let live = true
    const list = ids.split(',')
    Promise.all([
      rows(client.from('project_working_estimates').select('project_id,document').eq('tenant_id', tenantId).in('project_id', list)),
      rows(client.from('crew_assignments').select('member_id,project_id,work_date').eq('tenant_id', tenantId).in('project_id', list)),
      rows(client.from('crew_worklogs').select('project_id,hours').eq('tenant_id', tenantId).in('project_id', list)).catch(() => [] as Row[]),
      rows(client.from('work_norms').select('key,per_day').eq('tenant_id', tenantId)).catch(() => [] as Row[]),
    ]).then(([estimates, assigned, logs, normRows]) => {
      if (!live) return
      const docs = new Map(estimates.map(e => [String(e.project_id), e.document as WorkingEstimate]))
      const norms = Object.fromEntries(normRows.filter(r => Number(r.per_day) > 0).map(r => [String(r.key), Number(r.per_day)]))
      const past = new Map<string, number>(), logged = new Map<string, number>()
      for (const a of assigned) if (String(a.work_date) < today) past.set(String(a.project_id), (past.get(String(a.project_id)) ?? 0) + 1)
      for (const l of logs) logged.set(String(l.project_id), (logged.get(String(l.project_id)) ?? 0) + Number(l.hours ?? 0) / HOURS_PER_DAY)
      const done = new Map(list.map(id => [id, Math.max(past.get(id) ?? 0, logged.get(id) ?? 0)]))
      const future = assigned.filter(a => String(a.work_date) >= today).map(a => ({ member_id: String(a.member_id), project_id: String(a.project_id), work_date: String(a.work_date) }))
      setFacts({ docs, done, future, norms }); setFailed(false)
    }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [client, tenantId, ids, today, version])

  function change(patch: Partial<Settings>) {
    setSettings(previous => { const next = { ...previous, ...patch }; try { localStorage.setItem(key(tenantId), JSON.stringify(next)) } catch { /* private mode: keep in memory */ } return next })
  }

  const rate = averageRate(members.filter(m => m.active).map(m => m.hourly_rate_cents))
  const accepted = settings.accepted ?? []
  const planProjects: (PlanProject & { state: NeedState })[] = projects.map(p => {
    const suggestion = facts ? suggestDays(facts.docs.get(p.id), rate, facts.done.get(p.id) ?? 0, facts.norms) : null
    const state = needState(num(settings.need[p.id]), accepted.includes(p.id), suggestion)
    return { id: p.id, name: p.name, start: settings.startNow.includes(p.id) ? null : p.requested_start_date, deadline: p.requested_end_date, needDays: state.days ?? 0, state }
  })
  const people = members.map(m => ({ id: m.id, name: m.name, speed: Number(m.speed ?? 1), active: m.active }))
  const options = { from: today, saturdays: settings.saturdays, maxPerSite: settings.maxPerSite, fixed: facts?.future ?? [] }
  const plan = planSchedule(planProjects, people, options)
  const advice = planAdvice(planProjects, people, options, plan)
  const toApply = cellsToApply(plan, today, APPLY_DAYS, facts?.future ?? [])
  const missing = planProjects.filter(p => facts && p.state.kind === 'missing')
  const suggested = planProjects.filter(p => p.state.kind === 'suggested')
  /* Accepting keeps the suggestion live (it shrinks as days are worked); typing a number makes it the owner's own. */
  const accept = (ids: string[]) => change({ accepted: [...new Set([...accepted, ...ids])], need: Object.fromEntries(Object.entries(settings.need).filter(([k]) => !ids.includes(k))) })
  const edit = (id: string, value: string) => change({ need: { ...settings.need, [id]: value }, accepted: accepted.filter(a => a !== id) })
  const sourceText = (s: NeedState['source']) => s === 'labor' ? 'з «Праці» в кошторисі' : 'за нормами робіт'

  if (!projects.length) return null
  return <section className="crew-panel pl" aria-labelledby="pl-title">
    <div className="cs-head"><h2 id="pl-title">Найкращий графік під строки</h2>
      <div className="pl-controls">
        <label className="cs-check"><input type="checkbox" checked={settings.saturdays} onChange={e => change({ saturdays: e.target.checked })} /> Працювати в суботу</label>
        <label className="cs-check">Людей на об’єкті до <select value={settings.maxPerSite} onChange={e => change({ maxPerSite: Number(e.target.value) })}>{PER_SITE_CHOICES.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      </div></div>
    <p className="pl-lead">Програма ставить вільних людей туди, де строк ближчий, і перевіряє, чи всі об’єкти встигають. Роботу рахує в людино-днях (1 людина × 8 год): з «Праці» у кошторисі, а якщо її немає, — за обсягом і нормами робіт, мінус уже відпрацьовані дні.</p>
    {failed && <p className="crew-notice" role="alert">Не вдалося прочитати кошториси. Можна вписати обсяг роботи вручну.</p>}
    {suggested.length > 0 && <p className="pl-suggest-note">Жовті числа — мої пропозиції, порахувала сама. Поправте, де знаєте краще, або прийміть. Після цього число стане звичайним. <button type="button" className="cs-profile" onClick={() => accept(suggested.map(p => p.id))}>Прийняти всі пропозиції ({suggested.length})</button></p>}
    {missing.length > 0 && <p className="crew-notice pl-need-note">Вкажіть, скільки людино-днів роботи лишилось на: {missing.map(p => p.name).join(', ')}. Без цього графік їх не планує.</p>}
    <div className="pl-scroll"><table className="cs-grid pl-table"><thead><tr><th scope="col">Об’єкт</th><th scope="col">Строк</th><th scope="col">Роботи лишилось, людино-днів</th><th scope="col">Буде готово</th><th scope="col">Стан</th></tr></thead>
      <tbody>{planProjects.map(p => { const o = plan.outcomes.find(x => x.id === p.id)
        return <tr key={p.id}><th scope="row">{p.name}{p.start && p.start > today && <small>старт {short(p.start)}</small>}</th>
          <td data-label="Строк">{p.deadline ? short(p.deadline) : <small>без строку</small>}</td>
          <td data-label="Роботи лишилось, людино-днів"><input className={'pl-input' + (p.state.kind === 'missing' ? ' pl-need' : p.state.kind === 'suggested' ? ' pl-suggest' : '')} inputMode="decimal" aria-label={'Роботи лишилось на ' + p.name} placeholder="вкажіть" value={settings.need[p.id] ?? (p.state.days === null ? '' : String(p.state.days).replace('.', ','))} onChange={e => edit(p.id, e.target.value)} />
            {p.state.kind === 'suggested' && <><small>пропозиція · {sourceText(p.state.source)}</small><button type="button" className="pl-accept" onClick={() => accept([p.id])}>✓ Прийняти</button></>}</td>
          <td data-label="Буде готово">{!p.needDays ? '—' : o?.finish ? short(o.finish) : 'понад пів року'}</td>
          <td data-label="Стан">{!p.needDays ? '—' : !p.deadline ? <span className="pl-ok">без строку</span> : o && o.lateDays === 0 ? <span className="pl-ok">✓ встигає</span> : <span className="pl-late">⚠ запізнення {o && Number.isFinite(o.lateDays) ? o.lateDays + ' роб. дн.' : ''}</span>}</td></tr> })}</tbody></table></div>
    {advice.length > 0 && <div className="pl-advice"><h3>Як встигнути</h3><ul>{advice.map((a, i) => <li key={i}><span>{adviceText(a, true, short)}</span>
      {a.kind === 'saturdays' && <button type="button" onClick={() => change({ saturdays: true })}>Увімкнути суботи</button>}
      {a.kind === 'perSite' && <button type="button" onClick={() => change({ maxPerSite: a.count })}>Дозволити {a.count}</button>}
      {a.kind === 'startNow' && <button type="button" onClick={() => change({ startNow: [...settings.startNow, a.projectId] })}>Почати зараз</button>}
      {a.kind === 'people' && <button type="button" onClick={() => document.querySelector<HTMLInputElement>('.cs-form input')?.focus()}>Додати людину</button>}</li>)}</ul></div>}
    {plan.allOnTime && planProjects.some(p => p.needDays > 0) && <p className="pl-ok-note">Усі об’єкти встигають до строку.</p>}
    <div className="pl-apply"><button type="button" className="cs-profile" disabled={busy || !toApply.length} onClick={() => onApply(toApply, 'Графік заповнено на 2 тижні: ' + toApply.length + ' призначень')}>Застосувати на 2 тижні{toApply.length ? ` (${toApply.length})` : ''}</button>
      <small>{toApply.length ? 'Заповнюю тільки порожні клітинки. Ваші призначення не змінюю.' : 'На 2 тижні вперед додавати нічого: клітинки вже заповнені або роботи немає.'}</small></div>
  </section>
}
