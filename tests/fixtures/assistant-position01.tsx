import { createRoot } from 'react-dom/client'
import { Dashboard } from '../../src/app/Dashboard'
import '../../src/index.css'
import '../../src/App.css'
const project = { id: '11111111-1111-4111-8111-111111111111', tenant_id: 'test', name: 'Fixture project', customer_name: 'Client', state: 'DRAFT', archived_at: null, archive_revision: 0, brief_revision: 1, customer_contact: 'contact', project_address: 'Address', project_type: 'Flat', work_description: 'Work', measurements: { area_m2: 39, rooms: 2 }, customer_budget: 350000, customer_budget_currency: 'CZK', material_purchasing_responsibility: 'contractor', delivery_responsibility: 'contractor', requested_start_date: '2026-12-01', requested_end_date: '2027-01-01' }
const row = { id: 1, stableId: 'work:one', description: 'Work', quantity: '2', unit: 'm', rate: '100', purchaser: '' }
const document = { version: 1, source: null, contractPrice: '1000', rows: { work: [row], labor: [], materials: [], transport: [], other: [] } }
const client = { from: (table: string) => ({ select: () => { const chain = { eq: () => chain, or: async () => ({ data: [], error: null }), order: async () => ({ data: [project], error: null }), maybeSingle: async () => ({ data: table === 'projects' ? project : table === 'project_working_estimates' ? {revision: 1, document} : null, error: null }) }; return chain } }) }
createRoot(window.document.getElementById('root')!).render(<Dashboard identity={{ tenantId: 'test', companyName: 'Test company', userId: 'test' }} client={client as never} onSignOut={() => {}} />)
