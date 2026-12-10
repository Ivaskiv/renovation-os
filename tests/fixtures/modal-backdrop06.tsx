import { createRoot } from 'react-dom/client'
import { ProjectsPanel } from '../../src/features/projects/ProjectsPanel'
import '../../src/index.css'
import '../../src/App.css'
const project = { id: 'p', tenant_id: 't', name: 'Fixture', customer_name: null, state: 'DRAFT' }
const client = {
  auth: { getUser: () => new Promise(() => {}) },
  from: () => ({ select: () => { const chain = { eq: () => chain, order: async () => ({ data: [project], error: null }) }; return chain } }),
}
createRoot(document.getElementById('root')!).render(<ProjectsPanel client={client as never} tenantId="t" userId="u" companyName="Test" language="ua" openForm={false} closeForm={() => {}} route={{ section: 'projects', projectId: null, workspace: 'overview', invalid: false }} onRoute={() => true} onDeleted={() => {}} />)
