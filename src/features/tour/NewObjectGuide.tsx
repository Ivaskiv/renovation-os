/* GUIDE-NEW: checklist card «Нова stavba від А до Я» on the owner's real data. Polls the database every 5 s,
   ticks steps itself, and «Перейти» opens the right screen. Rules and texts: src/domain/newObjectGuide.ts. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import assistant from '../../../references/renovation-ai-assistant-png.png'
import { NARROW_TOUR } from '../../domain/platformTour'
import { GUIDE, guideCurrent, guideDone, guideKey, type GuideFacts, type GuideState } from '../../domain/newObjectGuide'
import './tour.css'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; language: 'ua' | 'cz'; state: GuideState; onState: (s: GuideState) => void; onClose: () => void
  goProjects: () => void; goShifts: () => void; openObject: (id: string) => void }
type Row = Record<string, unknown>
const EMPTY: GuideFacts = { projectId: null, workRows: 0, approved: false, activeWorkers: 0, assigned: 0, linkedAssigned: 0, shifts: 0 }

export function NewObjectGuide({ client, tenantId, language, state, onState, onClose, goProjects, goShifts, openObject }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [facts, setFacts] = useState<GuideFacts>(EMPTY), [folded, setFolded] = useState(() => typeof window !== 'undefined' && window.innerWidth < NARROW_TOUR)
  const load = useCallback(async () => {
    const rows = async (q: PromiseLike<{ data: unknown; error: unknown }>) => { const r = await q; return r.error ? [] : (r.data as Row[] ?? []) }
    let pid = state.projectId
    if (!pid) {
      const p = await rows(client.from('projects').select('id').eq('tenant_id', tenantId).eq('is_demo', false).gte('created_at', state.startedAt).order('created_at', { ascending: false }).limit(1))
      pid = p[0] ? String(p[0].id) : null
      if (pid) onState({ ...state, projectId: pid })
    }
    const members = await rows(client.from('crew_members').select('id,telegram_chat_id').eq('tenant_id', tenantId).eq('active', true).eq('is_demo', false))
    if (!pid) { setFacts({ ...EMPTY, activeWorkers: members.length }); return }
    const [proj, est, asg, sh] = await Promise.all([
      rows(client.from('projects').select('estimate_status,work_status').eq('id', pid)),
      rows(client.from('project_working_estimates').select('document').eq('project_id', pid)),
      rows(client.from('crew_assignments').select('member_id').eq('project_id', pid)),
      rows(client.from('crew_shifts').select('id').eq('project_id', pid).limit(1)),
    ])
    /* the object was deleted → start again from step 1 */
    if (!proj.length) { onState({ ...state, projectId: null }); setFacts({ ...EMPTY, activeWorkers: members.length }); return }
    const work = ((est[0]?.document as { rows?: { work?: { description?: string }[] } } | undefined)?.rows?.work ?? []).filter(r => String(r.description ?? '').trim())
    const assigned = new Set(asg.map(a => String(a.member_id)))
    setFacts({ projectId: pid, workRows: work.length, approved: proj[0]?.estimate_status === 'approved' || proj[0]?.work_status === 'in_progress',
      activeWorkers: members.length, assigned: assigned.size, linkedAssigned: members.filter(m => assigned.has(String(m.id)) && m.telegram_chat_id).length, shifts: sh.length })
  }, [client, tenantId, state]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); const t = window.setInterval(() => void load(), 5000); return () => window.clearInterval(t) }, [load])

  const done = guideDone(facts), cur = guideCurrent(facts), all = cur === -1
  const go = (i: number) => { const g = GUIDE[i].go; if (g === 'projects') goProjects(); else if (g === 'shifts') goShifts(); else if (facts.projectId) openObject(facts.projectId) }
  if (folded) return <div className="tr-layer folded guide-new"><div className="tr-chip" role="group" aria-label={L('Нова stavba від А до Я', 'Nová stavba od A do Z')}>
    <button type="button" className="tr-chip-open" onClick={() => setFolded(false)} aria-label={L('Показати майстра', 'Zobrazit průvodce')}><img src={assistant} alt="" /><span>{done.filter(Boolean).length} / {GUIDE.length}</span></button></div></div>
  return <div className="tr-layer guide-new" aria-live="polite">
    <div className="tr-card mood-point" data-place="bottom" role="dialog" aria-label={L('Нова stavba від А до Я', 'Nová stavba od A do Z')}>
      <img className="tr-avatar" src={assistant} alt="" />
      <div className="tr-bubble">
        <small className="tr-count">{L('Нова stavba від А до Я', 'Nová stavba od A do Z')} · {done.filter(Boolean).length} / {GUIDE.length}</small>
        <ol className="guide-steps">{GUIDE.map((g, i) => <li key={g.id} className={done[i] ? 'ok' : i === cur ? 'now' : ''}>
          <span aria-hidden="true">{done[i] ? '✅' : i === cur ? '👉' : '○'}</span>
          <span>{i === cur ? <b>{g.say[ua ? 0 : 1]}</b> : g.say[ua ? 0 : 1].split(':')[0].split('.')[0]}</span>
          {i === cur && <button type="button" className="tr-next" disabled={g.go === 'object' && !facts.projectId} onClick={() => { go(i); if (window.innerWidth < NARROW_TOUR) setFolded(true) }}>{L('Перейти', 'Přejít')}</button>}
        </li>)}</ol>
        {all && <p><b>{L('Готово! Об’єкт живе: кошторис, бригада, графік, табель — усе справжнє.', 'Hotovo! Stavba žije: rozpočet, parta, rozvrh, docházka — vše skutečné.')}</b></p>}
        <div className="tr-actions">
          <button type="button" className="tr-fold" onClick={() => setFolded(true)}>{L('Згорнути', 'Sbalit')}</button>
          <button type="button" className="tr-skip" onClick={() => { try { localStorage.removeItem(guideKey(tenantId)) } catch { /* private mode */ } onClose() }}>{all ? L('Закрити', 'Zavřít') : L('Завершити майстра', 'Ukončit průvodce')}</button>
        </div>
      </div>
    </div>
  </div>
}
