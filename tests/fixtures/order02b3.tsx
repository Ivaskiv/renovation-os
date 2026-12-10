import { createRoot } from 'react-dom/client'
import { OrderDetails } from '../../src/features/projects/ProjectsPanel'
import '../../src/index.css'
import '../../src/App.css'

const keys = ['customer_contact','project_address','project_type','work_description','measurements','customer_budget','customer_budget_currency','material_purchasing_responsibility','delivery_responsibility','requested_start_date','requested_end_date']
const project = { id: 'p', tenant_id: 't', name: 'Test project', customer_name: 'Test customer', state: 'DRAFT' }
const initial = { id: 'p', tenant_id: 't', brief_revision: 0, ...Object.fromEntries(keys.map(key => [key, null])), customer_contact: 'Contact', project_type: 'Flat', measurements: { area_m2: 72.5, rooms: 3, extra: { ceiling: 2.8, notes: ['keep'] } }, customer_budget: 123.45, customer_budget_currency: 'CZK', material_purchasing_responsibility: 'Customer', delivery_responsibility: 'Contractor', requested_start_date: '2027-01-01', requested_end_date: '2027-02-01' }
const read = () => JSON.parse(localStorage.getItem('brief') || JSON.stringify(initial))
const client = {
  from: () => ({ select: () => { const chain = { eq: () => chain, maybeSingle: async () => ({ data: read(), error: null }) }; return chain } }),
  rpc: async (_name: string, params: { p_brief: object; p_expected_revision: number }) => {
    localStorage.setItem('calls', JSON.stringify([...JSON.parse(localStorage.getItem('calls') || '[]'), { name: _name, params }]))
    if (localStorage.getItem('delay')) await new Promise(resolve => setTimeout(resolve, 350))
    const mode = localStorage.getItem('mode')
    if (mode === 'failure') return { data: null, error: { code: '500' } }
    if (mode === 'conflict' || params.p_expected_revision !== read().brief_revision) return { data: null, error: { code: '40001' } }
    const saved = { ...read(), ...params.p_brief, brief_revision: params.p_expected_revision + 1 }
    localStorage.setItem('brief', JSON.stringify(saved))
    return { data: saved, error: null }
  },
}
createRoot(document.getElementById('root')!).render(<OrderDetails project={project} language={new URLSearchParams(location.search).get('lang') === 'cz' ? 'cz' : 'ua'} client={client as never} />)
