import { createRoot } from 'react-dom/client'
import { Dashboard } from '../../src/app/Dashboard'
import '../../src/index.css'
import '../../src/App.css'

type Project = { id: string; tenant_id: string; name: string; customer_name: string | null; state: string; archived_at: null; archive_revision: number }
const read = (): Project[] => JSON.parse(localStorage.getItem('order01-projects') || '[]')
const client = { from: (table: string) => ({
  select: () => { let id = ''; const chain = { eq: (column: string, value: string) => { if (column === 'id') id = value; return chain }, order: async () => ({ data: table === 'projects' ? read() : [], error: null }), maybeSingle: async () => ({ data: table === 'projects' ? read().find(project => project.id === id) ?? null : null, error: null }) }; return chain },
  insert: (value: Pick<Project, 'tenant_id' | 'name' | 'customer_name'>) => ({ select: () => ({ single: async () => { const project: Project = { ...value, id: crypto.randomUUID(), state: 'DRAFT', archived_at: null, archive_revision: 0 }; localStorage.setItem('order01-projects', JSON.stringify([...read(), project])); return { data: project, error: null } } }) }),
}) }
createRoot(document.getElementById('root')!).render(<Dashboard identity={{ tenantId: 'test', companyName: 'Test company', userId: 'test' }} client={client as never} onSignOut={() => {}} />)
