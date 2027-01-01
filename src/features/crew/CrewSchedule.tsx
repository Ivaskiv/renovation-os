/* Crew and week schedule on real data (CREW-01): people × days, one object per cell. */
import { SchedulePlanner } from './SchedulePlanner'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { moveWeek, projectColorMap, weekStart } from './calendar'
import { copyWeek, headcount, isoDay, isWorkday, plannable, scheduleSignals, weekDays, type Assignment, type CrewMember, type ScheduleProject } from './schedule'
import { CrewDayView } from './CrewDayView'
import { CrewMemberDialog } from './CrewMemberDialog'
import { PortalLinkCard } from '../portal/PortalLinkCard'
import { VoiceWorkerCard } from './VoiceWorkerCard'
import { getDemoMode, inMode } from '../../app/demoMode'
import { CrewContact } from './CrewContact'
import { tomorrowIso } from '../../domain/messaging'
import { rateLabel, skillNames, type Specialization } from '../../domain/crew'
import './crewSchedule.css'

type Client = ReturnType<typeof createClient>
type Res = Promise<{ error: unknown }>
type Table = { insert: (v: object | object[]) => Res; update: (v: object) => { eq: (c: string, v: string) => Res }; delete: () => { eq: (c: string, v: string) => Res } }
type Props = { client: Client; tenantId: string; onOpenProject: (id: string) => void }

const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const short = (iso: string) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.'

const LEGACY_COLUMNS = 'id,name,trade,phone,active'
const PROFILE_COLUMNS = LEGACY_COLUMNS + ',skills,hourly_rate_cents,speed,engagement,daily_hours_limit'
const MEMBER_COLUMNS = PROFILE_COLUMNS + ',contact_channel,telegram_linked_at'
const PAY_COLUMNS = MEMBER_COLUMNS + ',tax_declaration,under_18'
const TERMS_COLUMNS = PAY_COLUMNS + ',work_facts,equipment'

export function CrewSchedule({ client, tenantId, onOpenProject }: Props) {
  const table = (name: 'crew_members' | 'crew_assignments') => client.from(name) as unknown as Table
  const [week, setWeek] = useState(() => weekStart(new Date()))
  const [members, setMembers] = useState<CrewMember[]>([])
  const [projects, setProjects] = useState<ScheduleProject[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [message, setMessage] = useState<string | null>(null)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ name: '', trade: '', phone: '' })
  const [showInactive, setShowInactive] = useState(false)
  const [editing, setEditing] = useState<CrewMember | null>(null)
  const [catalog, setCatalog] = useState<Specialization[]>([])
  const [tomorrowPlan, setTomorrowPlan] = useState<Assignment[]>([])
  const [company, setCompany] = useState('')
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>('loading')
  const days = useMemo(() => weekDays(week), [week])
  const prevDays = useMemo(() => weekDays(moveWeek(week, -1)), [week])
  const [today] = useState(() => isoDay(new Date()))

  const load = useCallback(async () => {
    const [m, p, a, t, c] = await Promise.all([
      /* Profile columns arrive with migration 20261226100000; until it is applied, read the old columns. */
      client.from('crew_members').select(TERMS_COLUMNS).eq('tenant_id', tenantId).order('name')
        .then(r => r.error ? client.from('crew_members').select(PAY_COLUMNS).eq('tenant_id', tenantId).order('name') : r)
        .then(r => r.error ? client.from('crew_members').select(MEMBER_COLUMNS).eq('tenant_id', tenantId).order('name') : r)
        .then(r => r.error ? client.from('crew_members').select(PROFILE_COLUMNS).eq('tenant_id', tenantId).order('name') : r)
        .then(r => r.error ? client.from('crew_members').select(LEGACY_COLUMNS).eq('tenant_id', tenantId).order('name') : r),
      client.from('projects').select('id,name,estimate_status,work_status,requested_start_date,requested_end_date,project_address').eq('tenant_id', tenantId).order('created_at', { ascending: false }),
      client.from('crew_assignments').select('id,member_id,project_id,work_date,note').eq('tenant_id', tenantId).gte('work_date', prevDays[0]).lte('work_date', days[6]),
      client.from('crew_assignments').select('id,member_id,project_id,work_date,note').eq('tenant_id', tenantId).eq('work_date', tomorrowIso(isoDay(new Date()))),
      client.from('tenants').select('name').eq('id', tenantId).maybeSingle(),
    ])
    if (m.error || p.error || a.error) throw m.error ?? p.error ?? a.error
    setTomorrowPlan((t.data ?? []) as Assignment[]); setCompany(String((c.data as { name?: unknown } | null)?.name ?? ''))
    /* ДЕМО-режим: ДЕМО people and objects only; otherwise real ones only — never both in one schedule. */
    const demo = getDemoMode()
    const ms = ((m.data ?? []) as CrewMember[]).filter(x => inMode(x.name, demo)), ids = new Set(ms.map(x => x.id))
    setMembers(ms); setProjects(((p.data ?? []) as ScheduleProject[]).filter(x => inMode(x.name, demo))); setAssignments(((a.data ?? []) as Assignment[]).filter(x => ids.has(x.member_id)))
  }, [client, tenantId, days, prevDays])

  useEffect(() => {
    let live = true
    Promise.resolve(client.from('tenant_specializations').select('code,name_uk,name_cs').eq('tenant_id', tenantId).eq('status', 'APPROVED').order('name_uk').limit(1000))
      .then(r => { if (!live) return; if (r.error) setCatalogState('error'); else { setCatalog((r.data ?? []) as Specialization[]); setCatalogState('ready') } }, () => { if (live) setCatalogState('error') })
    return () => { live = false }
  }, [client, tenantId])

  useEffect(() => {
    let live = true
    load().then(() => { if (live) setStatus('ready') }, () => { if (live) setStatus('error') })
    return () => { live = false }
  }, [load])

  const run = async (fn: () => Promise<{ error: unknown }>, ok?: string) => {
    setBusy(true); setMessage(null)
    try { const { error } = await fn(); if (error) throw error; await load(); if (ok) setMessage(ok) }
    catch { setMessage('Не вдалося зберегти. Оновіть сторінку й спробуйте ще раз.') }
    finally { setBusy(false) }
  }

  const colors = useMemo(() => projectColorMap(projects.map(p => p.id)), [projects])
  const open = useMemo(() => plannable(projects), [projects])
  const visibleMembers = members.filter(m => m.active || showInactive)
  const weekAssignments = assignments.filter(a => a.work_date >= days[0] && a.work_date <= days[6])
  const signals = scheduleSignals(days, today, members, projects, weekAssignments)
  const byProject = new Map(projects.map(p => [p.id, p]))
  const usedProjects = [...new Set([...open.map(p => p.id), ...weekAssignments.map(a => a.project_id)])].map(id => byProject.get(id)).filter(Boolean) as ScheduleProject[]

  function setCell(member: CrewMember, day: string, projectId: string) {
    const current = weekAssignments.find(a => a.member_id === member.id && a.work_date === day)
    if (!projectId && current) return void run(() => table('crew_assignments').delete().eq('id', current.id))
    if (!projectId) return
    if (current) return void run(() => table('crew_assignments').update({ project_id: projectId }).eq('id', current.id))
    return void run(() => table('crew_assignments').insert({ tenant_id: tenantId, member_id: member.id, project_id: projectId, work_date: day }))
  }
  function fillWeek(member: CrewMember, projectId: string) {
    const rows = days.filter(d => d >= today && isWorkday(d) && !weekAssignments.some(a => a.member_id === member.id && a.work_date === d)).map(d => ({ tenant_id: tenantId, member_id: member.id, project_id: projectId, work_date: d }))
    if (rows.length) void run(() => table('crew_assignments').insert(rows), member.name + ': Пн–Сб заповнено')
  }
  /* GUIDE-UX: a worker who joins the bot while this page is open gets «Telegram ✓» when the owner comes back to the tab */
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') void load().catch(() => undefined) }
    document.addEventListener('visibilitychange', back); window.addEventListener('focus', back)
    const t = window.setInterval(back, 30000)
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); window.clearInterval(t) }
  }, [load])
  function copyPrevious() {
    const rows = copyWeek(assignments, prevDays, days, weekAssignments, new Set(open.map(p => p.id))).map(r => ({ ...r, tenant_id: tenantId }))
    if (!rows.length) { setMessage('Немає чого копіювати: минулий тиждень порожній або клітинки вже заповнені.'); return }
    void run(() => table('crew_assignments').insert(rows), 'Скопійовано ' + rows.length + ' призначень з минулого тижня')
  }
  function addMember() {
    const name = form.name.trim(); if (!name) return
    void run(async () => { const r = await table('crew_members').insert({ tenant_id: tenantId, name, trade: form.trade.trim() || null, phone: form.phone.trim() || null }); if (!r.error) setForm({ name: '', trade: '', phone: '' }); return r }, name + ' додано в бригаду')
  }
  const saveMember = async (m: CrewMember, patch: object) => {
    setBusy(true); setMessage(null)
    try { const { error } = await table('crew_members').update(patch).eq('id', m.id); if (error) return false; await load(); setMessage(m.name + ': профіль збережено'); return true }
    catch { return false } finally { setBusy(false) }
  }
  const toggleActive = (m: CrewMember) => void run(() => table('crew_members').update({ active: !m.active }).eq('id', m.id))

  if (status === 'loading') return <section className="crew-panel"><p role="status">Завантаження графіка…</p></section>
  if (status === 'error') return <section className="crew-panel"><p role="alert">Не вдалося завантажити бригаду й графік. Оновіть сторінку.</p></section>

  return <div className="cs">
    <section className="crew-panel">
      <div className="cs-head"><h2>Графік на тиждень</h2>
        <div className="crew-week-controls"><button type="button" aria-label="Попередній тиждень" onClick={() => setWeek(w => moveWeek(w, -1))}>‹</button><strong>{short(days[0])} – {short(days[6])} {days[6].slice(0, 4)}</strong><button type="button" aria-label="Наступний тиждень" onClick={() => setWeek(w => moveWeek(w, 1))}>›</button><button type="button" onClick={() => setWeek(weekStart(new Date()))}>Сьогодні</button><button type="button" disabled={busy || !open.length} onClick={copyPrevious} title="Скопіювати призначення з минулого тижня">Як минулого тижня</button></div></div>
      {!open.length && <p className="crew-notice">Немає погоджених об'єктів. Людей можна призначати на об'єкт після того, як замовник погодив кошторис.</p>}
      {visibleMembers.length === 0 ? <p className="crew-notice">У бригаді ще нікого немає. Додайте першу людину в панелі «Бригада»: ім'я, спеціальність, телефон.</p> :
      <><CrewDayView days={days} today={today} weekdayNames={WD} short={short} members={visibleMembers} assignments={weekAssignments} open={open} byProject={byProject} colors={colors} busy={busy} setCell={setCell} />
      <div className="cs-scroll"><table className="cs-grid"><thead><tr><th scope="col">Людина</th>{days.map((d, i) => <th scope="col" key={d} className={(d === today ? 'today ' : '') + (isWorkday(d) ? '' : 'off')}>{WD[i]}<small>{short(d)}</small></th>)}<th scope="col"><span className="sr">Дії</span></th></tr></thead>
        <tbody>{visibleMembers.map(m => <tr key={m.id} className={m.active ? '' : 'inactive'}><th scope="row"><b>{m.name}</b>{(m.skills?.length || m.trade) && <small>{m.skills?.length ? skillNames(m.skills, catalog, true).slice(0, 2).join(', ') : m.trade}</small>}</th>
          {days.map(d => { const a = weekAssignments.find(x => x.member_id === m.id && x.work_date === d), p = a ? byProject.get(a.project_id) : undefined
            const bad = p && (p.work_status === 'finished' || p.estimate_status !== 'approved')
            return <td key={d} className={(isWorkday(d) ? '' : 'off ') + (bad ? 'bad' : '')} style={p ? { boxShadow: 'inset 4px 0 0 ' + colors.get(p.id) } : undefined}>
              <select aria-label={m.name + ', ' + short(d)} value={a?.project_id ?? ''} disabled={busy || !m.active} onChange={e => setCell(m, d, e.target.value)}>
                <option value="">—</option>{(p && !open.some(o => o.id === p.id) ? [p, ...open] : open).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></td> })}
          <td className="cs-acts">{m.active && open.length > 0 && <select aria-label={'Заповнити Пн–Сб для ' + m.name} value="" disabled={busy} onChange={e => e.target.value && fillWeek(m, e.target.value)}><option value="">Пн–Сб →</option>{open.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}</td></tr>)}</tbody>
        {usedProjects.length > 0 && <tfoot>{usedProjects.map(p => <tr key={p.id}><th scope="row"><button type="button" className="cs-link" style={{ borderLeftColor: colors.get(p.id) }} onClick={() => onOpenProject(p.id)}>{p.name}</button><small>{p.work_status === 'in_progress' ? 'в роботі' : p.work_status === 'finished' ? 'завершено' : 'погоджено, не почато'}</small></th>
          {days.map(d => { const n = headcount(weekAssignments, p.id, d), gap = n === 0 && p.work_status === 'in_progress' && isWorkday(d) && d >= today && !(p.requested_end_date && d > p.requested_end_date)
            return <td key={d} className={'num ' + (gap ? 'gap' : '')}>{n || (gap ? '0 ⚠' : '')}</td> })}<td></td></tr>)}</tfoot>}
      </table></div></>}
      {message && <p className="cs-msg" role="status">{message}</p>}
    </section>

    <SchedulePlanner client={client} tenantId={tenantId} members={members} projects={open} today={today} version={assignments} busy={busy} short={short} onApply={(cells, msg) => void run(() => table('crew_assignments').insert(cells.map(c => ({ ...c, tenant_id: tenantId }))), msg)} />

    <aside className="cs-side">
      <section className="crew-panel"><h2>Сигнали власнику</h2>{signals.length === 0 ? <p>Конфліктів на цьому тижні немає.</p> :
        <ul className="cs-signals">{signals.slice(0, 12).map((s, i) => <li key={i} className={s.kind}><b>{short(s.date)}</b> {s.text}</li>)}{signals.length > 12 && <li>…ще {signals.length - 12}</li>}</ul>}</section>
      <section className="crew-panel"><h2>Бригада · {members.filter(m => m.active).length}</h2>
        <form className="cs-form" onSubmit={e => { e.preventDefault(); addMember() }}>
          <input aria-label="Ім'я" placeholder="Ім'я" maxLength={120} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          <input aria-label="Спеціальність" placeholder="Спеціальність (плиточник…)" maxLength={80} value={form.trade} onChange={e => setForm(f => ({ ...f, trade: e.target.value }))} />
          <input aria-label="Телефон" placeholder="Телефон" inputMode="tel" maxLength={40} value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
          <button type="submit" disabled={busy || !form.name.trim()}>+ Додати</button>
          <button type="button" className="cs-voice" aria-expanded={voiceOpen} onClick={() => setVoiceOpen(v => !v)}>🎤 Надиктувати з усіма даними</button></form>
        {voiceOpen && <VoiceWorkerCard client={client} tenantId={tenantId} onClose={() => setVoiceOpen(false)} onSaved={name => { setVoiceOpen(false); void load().then(() => setMessage(name + ': додано. Відкрийте «Профіль», щоб доповнити.')) }} />}
        <ul className="cs-members">{members.filter(m => m.active || showInactive).map(m => <li key={m.id}><span className="cs-member"><b>{m.name}</b><small>{[(m.skills?.length ? skillNames(m.skills, catalog, true).join(', ') : m.trade), m.hourly_rate_cents != null ? rateLabel(m.hourly_rate_cents, true) : '', m.phone].filter(Boolean).join(' · ')}</small></span><button type="button" className="cs-profile" disabled={busy} onClick={() => setEditing(m)}>Профіль</button><CrewContact client={client} member={m} company={company} tomorrow={tomorrowIso(today)} busy={busy} plan={(() => { const x = tomorrowPlan.find(y => y.member_id === m.id), pr = x ? byProject.get(x.project_id) : undefined; return x && pr ? { date: x.work_date, projectName: pr.name, address: pr.project_address, note: x.note } : null })()} /><button type="button" disabled={busy} onClick={() => toggleActive(m)}>{m.active ? 'Не працює' : 'Повернути'}</button></li>)}</ul>
        {members.some(m => !m.active) && <label className="cs-check"><input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} /> Показати тих, хто не працює</label>}
      </section>
    </aside>
    {editing && <CrewMemberDialog member={editing} catalog={catalog} catalogState={catalogState} busy={busy} onClose={() => setEditing(null)} onSave={patch => saveMember(editing, patch)}
      extra={<PortalLinkCard client={client} kind="worker" targetId={editing.id} name={editing.name} phone={editing.phone} />} />}
  </div>
}
