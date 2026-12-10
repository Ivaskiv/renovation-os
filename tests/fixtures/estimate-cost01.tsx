import { createRoot } from 'react-dom/client'
import { Dashboard } from '../../src/app/Dashboard'
import '../../src/index.css'
import '../../src/App.css'
const project = { id: '11111111-1111-4111-8111-111111111111', tenant_id: 'test', name: 'Object', customer_name: 'Client', state: 'DRAFT', archived_at: null, archive_revision: 0 }
let estimate = JSON.parse(sessionStorage.getItem('cost01-estimate') || 'null') || { revision: 1, document: { version: 1, source: null, contractPrice: '1000', costForecast: { equipment:'0',subcontracting:'0',overhead:'0',reserve:'0' }, rows: { work: [{ id: 1, stableId: 'work:1', description: 'Work', quantity: '2', unit: 'm2', rate: '100', purchaser: '', costs:{materials:'100'} }], labor: [{id:2,description:'Labor',quantity:'1',unit:'h',rate:'0',purchaser:''}], materials: [{id:3,description:'Extra',quantity:'1',unit:'ks',rate:'50',purchaser:'contractor'}], transport: [{id:4,description:'Transport',quantity:'',unit:'',rate:'0',purchaser:''}], other: [{id:5,description:'Other',quantity:'',unit:'',rate:'0',purchaser:''}] } } }
const client = {
  from: (table: string) => ({ select: () => { const chain = { eq: () => chain, or: async () => ({ data: [], error: null }), order: async () => ({ data: table === 'projects' ? [project] : [], error: null }), maybeSingle: async () => ({ data: table === 'projects' ? project : table === 'project_working_estimates' ? estimate : null, error: null }) }; return chain } }),
  rpc: async (name: string, args: { p_expected_revision: number; p_document: typeof estimate.document }) => {
    if (name !== 'save_project_working_estimate') throw new Error('Unexpected RPC')
    const mode = sessionStorage.getItem('mode')
    sessionStorage.setItem('calls', String(Number(sessionStorage.getItem('calls') || 0) + 1))
    await new Promise(resolve => setTimeout(resolve, 250))
    if (mode === 'conflict') { estimate = structuredClone(estimate); estimate.revision++; estimate.document.rows.work[0].rate = '777'; return { data: null, error: { code: '40001' } } }
    if (mode === 'error') return { data: null, error: { code: '500' } }
    estimate = { revision: args.p_expected_revision + 1, document: structuredClone(args.p_document) }; sessionStorage.setItem('cost01-estimate', JSON.stringify(estimate))
    return { data: [{ revision: estimate.revision }], error: null }
  },
}
createRoot(document.getElementById('root')!).render(<Dashboard identity={{ tenantId: 'test', companyName: 'Test', userId: 'test' }} client={client as never} onSignOut={() => { document.body.dataset.signedOut = 'yes' }} />)
