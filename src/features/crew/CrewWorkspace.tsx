import { OnShiftNow } from './OnShiftNow'
import { SubcontractDeadlines } from './SubcontractDeadlines'
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { projectColorMap } from './calendar'
import { STAGE_LABEL, contractPriceCents, crowns, newestFirst, stageOf } from '../../domain/portfolio'
import { pragueToday, useHomeFacts, type HomeFacts } from '../../app/home/useHomeFacts'
import '../../app/home/home.css'
import type { Project } from '../projects/ProjectsPanel'
import './crew.css'
import { CrewSchedule } from './CrewSchedule'
import { SpecializationApproval } from './SpecializationApproval'

type Props = { demoActive?: boolean; client: ReturnType<typeof createClient>; tenantId: string; language: 'ua' | 'cz'; loadProjects: (client: ReturnType<typeof createClient>, tenantId: string) => Promise<Project[]>; onNewProject: () => void; onOpenProject: (id: string) => void; onDeleteProject: (project: Project) => void; onArchiveProject: (project: Project) => void }

/* Objects on the crew page: compact tiles (colour, stage, price, people today). Archive and delete live in Objects. */
export function ProjectCards({ projects, language, facts, onOpenProject = () => {} }: { projects: Project[]; language: 'ua' | 'cz'; client?: ReturnType<typeof createClient>; tenantId?: string; facts?: HomeFacts; onOpenProject?: (id: string) => void; onDeleteProject?: (project: Project) => void; onArchiveProject?: (project: Project) => void }) {
  const ua = language === 'ua'
  const projectColors = projectColorMap(projects.map(project => project.id))
  const known = facts?.status === 'ready' && !facts.unavailable.lifecycle
  const items = newestFirst(projects.map(p => { const f = facts?.lifecycle.get(p.id) ?? {}; return { ...p, createdAt: f.createdAt ?? null, f } }))
  return <ul className="crew-tiles">{items.map(item => {
    const f = item.f, stage = stageOf({ estimateStatus: f.estimateStatus ?? 'draft', workStatus: f.workStatus ?? 'not_started' })
    const price = contractPriceCents(f.approvedCents, f.documentPrice), people = facts ? new Set(facts.today.filter(a => a.projectId === item.id).map(a => a.memberId)).size : 0
    return <li key={item.id}><button type="button" className="crew-tile" onClick={() => onOpenProject(item.id)}>
      <span className="crew-tile-mark" style={{ backgroundColor: projectColors.get(item.id) }} aria-hidden="true" />
      <span className="crew-tile-body"><strong>{item.name}</strong>
        <span className="crew-tile-meta">{known && <span className={'home-stage ' + stage}>{STAGE_LABEL[stage][ua ? 0 : 1]}</span>}<span>{price !== null ? crowns(price) : (ua ? 'ціни ще немає' : 'bez ceny')}</span></span>
        <small>{people ? (ua ? `сьогодні людей: ${people}` : `dnes lidí: ${people}`) : (ua ? 'сьогодні нікого' : 'dnes nikdo')}</small></span>
      <span className="crew-tile-go" aria-hidden="true">›</span>
    </button></li>
  })}</ul>
}

export function CrewWorkspace({ client, tenantId, language, loadProjects, onNewProject, onOpenProject }: Props) {
  const specializationRevision = 0
  const [projects, setProjects] = useState<Project[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const ua = language === 'ua'
  const [today] = useState(() => pragueToday(new Date()))
  const facts = useHomeFacts(client, tenantId, 0, today)
  useEffect(() => {
    let current = true
    void loadProjects(client, tenantId).then(items => { if (current) { setProjects(items); setStatus('ready') } }).catch(() => { if (current) setStatus('error') })
    return () => { current = false }
  }, [client, tenantId, loadProjects])
  return <div className="content crew-page">
    <header className="home-head crew-head"><div><p className="home-eyebrow">{ua ? 'Хто де працює цього тижня · одна людина — один об’єкт на день' : 'Kdo kde pracuje tento týden · jeden člověk — jedna stavba denně'}</p><h1>{ua ? 'Графік' : 'Rozvrh'}</h1></div>
      <div className="home-head-actions"><button type="button" className="home-btn" onClick={onNewProject}>＋ {ua ? 'Новий об’єкт' : 'Nová stavba'}</button></div></header>
    <OnShiftNow client={client} language={language} />
    <SubcontractDeadlines client={client} tenantId={tenantId} ua={language === 'ua'} onOpenProject={onOpenProject} />
    <CrewSchedule client={client} tenantId={tenantId} onOpenProject={onOpenProject} />
    <section className="home-panel crew-objects" aria-labelledby="crew-projects">
      <div className="home-panel-head"><h2 id="crew-projects">{ua ? 'Об’єкти' : 'Stavby'}{status === 'ready' && projects.length ? ` · ${projects.length}` : ''}</h2></div>
      {status === 'loading' ? <p className="home-empty" role="status">{ua ? 'Завантаження об’єктів…' : 'Načítání staveb…'}</p> : status === 'error' ? <p className="home-empty" role="alert">{ua ? 'Не вдалося завантажити об’єкти.' : 'Stavby se nepodařilo načíst.'}</p> : projects.length ? <ProjectCards projects={projects} language={language} facts={facts} onOpenProject={onOpenProject} /> : <p className="home-empty">{ua ? 'Об’єктів поки немає.' : 'Zatím nejsou žádné stavby.'}</p>}
    </section>
    <details className="crew-panel"><summary>{ua ? 'Довідник спеціалізацій' : 'Číselník specializací'}</summary><SpecializationApproval key={specializationRevision} client={client} tenantId={tenantId} language={language} /></details>
  </div>
}
