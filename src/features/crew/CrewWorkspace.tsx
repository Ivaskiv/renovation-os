import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { projectColorMap } from './calendar'
import { ProjectCard } from '../projects/ProjectsPanel'
import type { Project } from '../projects/ProjectsPanel'
import './crew.css'
import { CrewSchedule } from './CrewSchedule'
import { SpecializationApproval } from './SpecializationApproval'

type Props = { demoActive?: boolean; client: ReturnType<typeof createClient>; tenantId: string; language: 'ua' | 'cz'; loadProjects: (client: ReturnType<typeof createClient>, tenantId: string) => Promise<Project[]>; onNewProject: () => void; onOpenProject: (id: string) => void; onDeleteProject: (project: Project) => void; onArchiveProject: (project: Project) => void }

export function ProjectCards({ projects, language, client, tenantId, onOpenProject = () => {}, onDeleteProject = () => {}, onArchiveProject = () => {} }: { projects: Project[]; language: 'ua' | 'cz'; client?: ReturnType<typeof createClient>; tenantId?: string; onOpenProject?: (id: string) => void; onDeleteProject?: (project: Project) => void; onArchiveProject?: (project: Project) => void }) {
  const projectColors = projectColorMap(projects.map(project => project.id))
  return <div className="crew-projects">{projects.map(project => <ProjectCard key={project.id} project={project} language={language} client={client} tenantId={tenantId} color={projectColors.get(project.id)} onOpen={onOpenProject} onDelete={onDeleteProject} onArchive={onArchiveProject} />)}</div>
}

export function CrewWorkspace({ client, tenantId, language, loadProjects, onNewProject, onOpenProject, onDeleteProject, onArchiveProject }: Props) {
  const specializationRevision = 0
  const [projects, setProjects] = useState<Project[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const ua = language === 'ua'
  useEffect(() => {
    let current = true
    void loadProjects(client, tenantId).then(items => { if (current) { setProjects(items); setStatus('ready') } }).catch(() => { if (current) setStatus('error') })
    return () => { current = false }
  }, [client, tenantId, loadProjects])
  return <div className="content crew-page">
    <div className="crew-hero"><div><h1>{ua ? 'БРИГАДА І ГРАФІК' : 'TÝM A ROZVRH'}</h1><p>{ua ? 'Хто де працює цього тижня · одна людина — один об\'єкт на день' : 'Plánování staveb · výkazy a mzdy samostatně'}</p></div><div className="crew-actions"><button type="button" className="new-project-button" onClick={onNewProject}>+ {ua ? 'НОВА STAVBA' : 'NOVÁ STAVBA'}</button></div></div>
    <CrewSchedule client={client} tenantId={tenantId} onOpenProject={onOpenProject} />
    <h2 id="crew-projects">STAVBY</h2>{status === 'loading' ? <p role="status">{ua ? 'Завантаження об’єктів…' : 'Načítání staveb…'}</p> : status === 'error' ? <p role="alert">{ua ? 'Не вдалося завантажити об’єкти.' : 'Stavby se nepodařilo načíst.'}</p> : projects.length ? <ProjectCards projects={projects} language={language} client={client} tenantId={tenantId} onOpenProject={onOpenProject} onDeleteProject={onDeleteProject} onArchiveProject={onArchiveProject} /> : <p>{ua ? 'Об’єктів поки немає.' : 'Zatím nejsou žádné stavby.'}</p>}
    <details className="crew-panel"><summary>{ua ? 'ДОВІДНИК · адміністрування' : 'ČÍSELNÍK · správa'}</summary><SpecializationApproval key={specializationRevision} client={client} tenantId={tenantId} language={language} /></details>
  </div>
}
