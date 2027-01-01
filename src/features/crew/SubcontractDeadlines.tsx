/* SCHEDULE-SC: on «Графік» the owner also sees subcontractors — they have no shifts, their schedule is milestones with
   deadlines. Overdue in red, «на перевірці» means waiting for the owner. Opens the object to decide. */
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { daysLate, msTitle, overdue, type Milestone } from '../../domain/subcontract'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
type Item = Milestone & { member: string; project: string; projectId: string }
const kc = (c: number) => Math.round(c / 100).toLocaleString('cs-CZ') + ' Kč'
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date())

export function SubcontractDeadlines({ client, tenantId, ua, onOpenProject }: { client: Client; tenantId: string; ua: boolean; onOpenProject: (id: string) => void }) {
  const L = (u: string, c: string) => (ua ? u : c)
  const [items, setItems] = useState<Item[]>([])
  useEffect(() => {
    let live = true
    const q = (t: string, c: string) => Promise.resolve(client.from(t).select(c).eq('tenant_id', tenantId)).then(r => (r.error ? [] : r.data ?? []) as unknown as Row[])
    void Promise.all([q('subcontracts', 'id,project_id,member_id,status'), q('subcontract_milestones', '*'), q('crew_members', 'id,name'), q('projects', 'id,name')]).then(([s, m, c, p]) => {
      if (!live) return
      const subs = new Map(s.filter(x => x.status === 'agreed' || x.status === 'in_progress').map(x => [String(x.id), x]))
      const name = new Map(c.map(x => [String(x.id), String(x.name)])), proj = new Map(p.map(x => [String(x.id), String(x.name)]))
      setItems((m as unknown as Milestone[]).filter(x => subs.has(x.subcontract_id) && x.status !== 'accepted').map(x => {
        const sc = subs.get(x.subcontract_id)!
        return { ...x, member: name.get(String(sc.member_id)) ?? '', project: proj.get(String(sc.project_id)) ?? '', projectId: String(sc.project_id) }
      }).sort((a, b) => String(a.due_date ?? '9').localeCompare(String(b.due_date ?? '9'))))
    })
    return () => { live = false }
  }, [client, tenantId])
  if (!items.length) return null
  const d = today()
  return <section className="home-panel sc-deadlines" aria-label={L('Підрядники: етапи й дедлайни', 'Zhotovitelé: etapy a termíny')}>
    <h2>{L('Підрядники: етапи й дедлайни', 'Zhotovitelé: etapy a termíny')}</h2>
    <ul>{items.map(x => <li key={x.id} className={overdue(x, d) ? 'late' : x.status === 'submitted' ? 'wait' : ''}>
      <b>{x.due_date ? x.due_date.split('-').reverse().join('.') : '—'}</b>
      <span>{x.member} · {msTitle(x.title, ua)}<small>{x.project} · {kc(x.price_cents)}{overdue(x, d) ? ' · ' + L(`прострочено ${daysLate(x, d)} дн.`, `zpoždění ${daysLate(x, d)} dní`) : x.status === 'submitted' ? ' · ' + L('чекає вашого рішення', 'čeká na vaše rozhodnutí') : x.status === 'rejected' ? ' · ' + L('на доробці', 'k dopracování') : ''}</small></span>
      <button type="button" className="home-link" onClick={() => onOpenProject(x.projectId)}>{L('Відкрити', 'Otevřít')}</button>
    </li>)}</ul>
  </section>
}
