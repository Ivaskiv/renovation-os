import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { moveWeek, projectColorMap, weekStart } from './calendar'
import { ProjectCard } from '../projects/ProjectsPanel'
import type { Project } from '../projects/ProjectsPanel'
import './crew.css'
import WorkersDemoPage from './WorkersDemoPage'
import { SpecializationApproval } from './SpecializationApproval'

type Props = { demoActive?: boolean; client: ReturnType<typeof createClient>; tenantId: string; language: 'ua' | 'cz'; loadProjects: (client: ReturnType<typeof createClient>, tenantId: string) => Promise<Project[]>; onNewProject: () => void; onOpenProject: (id: string) => void; onDeleteProject: (project: Project) => void; onArchiveProject: (project: Project) => void }

export function ProjectCards({ projects, language, client, tenantId, onOpenProject = () => {}, onDeleteProject = () => {}, onArchiveProject = () => {} }: { projects: Project[]; language: 'ua' | 'cz'; client?: ReturnType<typeof createClient>; tenantId?: string; onOpenProject?: (id: string) => void; onDeleteProject?: (project: Project) => void; onArchiveProject?: (project: Project) => void }) {
  const projectColors = projectColorMap(projects.map(project => project.id))
  return <div className="crew-projects">{projects.map(project => <ProjectCard key={project.id} project={project} language={language} client={client} tenantId={tenantId} color={projectColors.get(project.id)} onOpen={onOpenProject} onDelete={onDeleteProject} onArchive={onArchiveProject} />)}</div>
}

export function CrewWorkspace({ client, tenantId, language, loadProjects, onNewProject, onOpenProject, onDeleteProject, onArchiveProject, demoActive = true }: Props) {
  const [specializationRevision, setSpecializationRevision] = useState(0)
  const [projects, setProjects] = useState<Project[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [week, setWeek] = useState(() => weekStart(new Date()))
  const ua = language === 'ua'
  useEffect(() => {
    let current = true
    void loadProjects(client, tenantId).then(items => { if (current) { setProjects(items); setStatus('ready') } }).catch(() => { if (current) setStatus('error') })
    return () => { current = false }
  }, [client, tenantId, loadProjects])
  const locale = ua ? 'uk-UA' : 'cs-CZ'
  const days = Array.from({ length: 7 }, (_, index) => { const date = new Date(week); date.setDate(date.getDate() + index); return date })
  return <div className="content crew-page">
    <div className="crew-hero"><div><h1>{ua ? 'БРИГАДА І ГРАФІК' : 'TÝM A ROZVRH'}</h1><p>{ua ? 'Планування STAVBY · табель і виплати окремо' : 'Plánování staveb · výkazy a mzdy samostatně'}</p></div><div className="crew-actions"><button type="button" className="new-project-button" onClick={onNewProject}>+ {ua ? 'НОВА STAVBA' : 'NOVÁ STAVBA'}</button>{!demoActive && <button type="button" disabled title={ua ? 'Дані бригади та графіка недоступні' : 'Údaje týmu a rozvrhu nejsou dostupné'}>{ua ? 'СТВОРИТИ МІСЯЦЬ' : 'VYTVOŘIT MĚSÍC'}</button>}</div></div>
    {demoActive && <WorkersDemoPage projects={projects.map(project => ({ id: project.id, name: project.name }))} client={client} tenantId={tenantId} language={language} onDraftCreated={() => setSpecializationRevision(value => value + 1)} />}
    <h2 id="crew-projects">STAVBY</h2>{status === 'loading' ? <p role="status">{ua ? 'Завантаження об’єктів…' : 'Načítání staveb…'}</p> : status === 'error' ? <p role="alert">{ua ? 'Не вдалося завантажити об’єкти.' : 'Stavby se nepodařilo načíst.'}</p> : projects.length ? <ProjectCards projects={projects} language={language} client={client} tenantId={tenantId} onOpenProject={onOpenProject} onDeleteProject={onDeleteProject} onArchiveProject={onArchiveProject} /> : <p>{ua ? 'Об’єктів поки немає.' : 'Zatím nejsou žádné stavby.'}</p>}
    {!demoActive && <div className="crew-layout"><section className="crew-panel"><h2>{ua ? 'ГРАФІК ТА ТАБЕЛЬ' : 'ROZVRH A VÝKAZ'}</h2><div className="crew-week-controls"><button type="button" aria-label={ua ? 'Попередній тиждень' : 'Předchozí týden'} onClick={() => setWeek(value => moveWeek(value, -1))}>‹</button><strong>{days[0].toLocaleDateString(locale)} – {days[6].toLocaleDateString(locale)}</strong><button type="button" aria-label={ua ? 'Наступний тиждень' : 'Další týden'} onClick={() => setWeek(value => moveWeek(value, 1))}>›</button><button type="button" onClick={() => setWeek(weekStart(new Date()))}>{ua ? 'Сьогодні' : 'Dnes'}</button></div><div className="crew-days" aria-label={ua ? 'Дні тижня' : 'Dny týdne'}>{days.map(day => <div key={day.toISOString()}><strong>{day.toLocaleDateString(locale, { weekday: 'short' })}</strong><span>{day.toLocaleDateString(locale, { day: 'numeric', month: 'numeric' })}</span></div>)}</div><p className="crew-notice">{ua ? 'Працівники та призначення недоступні. Планові зміни і фактичні години з’являться після підключення захищеного джерела даних.' : 'Pracovníci a přiřazení nejsou dostupní. Plánované směny a skutečné hodiny se zobrazí po připojení zabezpečeného zdroje dat.'}</p></section>
    <aside className="crew-summary"><section className="crew-panel"><h2>{ua ? 'Завантаження бригади' : 'Vytížení týmu'}</h2><p>{ua ? 'Дані недоступні' : 'Údaje nejsou dostupné'}</p></section><section className="crew-panel"><h2>{ua ? 'Сигнали власнику' : 'Upozornění majiteli'}</h2><p>{ua ? 'Терміни та зміни графіка недоступні' : 'Termíny a změny rozvrhu nejsou dostupné'}</p></section><section className="crew-panel"><h2>{ua ? 'Зарплати й виплати' : 'Mzdy a platby'}</h2><p>{ua ? 'Підтверджені дані недоступні' : 'Potvrzené údaje nejsou dostupné'}</p></section></aside></div>}
    <details className="crew-panel"><summary>{ua ? 'ДОВІДНИК · адміністрування' : 'ČÍSELNÍK · správa'}</summary><SpecializationApproval key={specializationRevision} client={client} tenantId={tenantId} language={language} /></details>
  </div>
}
