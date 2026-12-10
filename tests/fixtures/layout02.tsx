import { createRoot } from 'react-dom/client'
import { Dashboard } from '../../src/app/Dashboard'
import '../../src/index.css'
import '../../src/App.css'

const project = { id: '11111111-1111-4111-8111-111111111111', tenant_id: 'test', name: 'FANDA SVITINSKYJ', customer_name: 'Client', state: 'DRAFT', archived_at: null, archive_revision: 0 }
const client = { from: (table: string) => ({ select: () => { let projectId = ''; const chain = { eq: (column: string, value: string) => { if (column === 'id') projectId = value; return chain }, or: async () => ({ data: [], error: null }), order: async () => ({ data: table === 'projects' ? [project, { ...project, id: '22222222-2222-4222-8222-222222222222', name: 'Second project' }] : [], error: null }), maybeSingle: async () => ({ data: table === 'projects' ? (projectId === '22222222-2222-4222-8222-222222222222' ? { ...project, id: projectId, name: 'Second project' } : project) : null, error: null }) }; return chain } }) }
createRoot(document.getElementById('root')!).render(<Dashboard identity={{ tenantId: 'test', companyName: 'Test company', userId: 'test' }} client={client as never} onSignOut={() => {}} />)
