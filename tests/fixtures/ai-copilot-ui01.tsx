import { createRoot } from 'react-dom/client'
import { Dashboard } from '../../src/app/Dashboard'
import { materialReviewKey, workCostReviewKey, normalizeWorkingEstimate } from '../../src/features/estimates/utils/estimate'
import '../../src/index.css'
import '../../src/App.css'
const project = { id: '11111111-1111-4111-8111-111111111111', tenant_id: 'test', name: 'Object', customer_name: 'Client', state: 'DRAFT', archived_at: null, archive_revision: 0, brief_revision: 1, customer_contact: null, project_address: null, project_type: null, work_description: null, measurements: null, customer_budget: 1000, customer_budget_currency: 'CZK', material_purchasing_responsibility: null, delivery_responsibility: null, requested_start_date: null, requested_end_date: null }
let estimate = { revision: 1, document: { version: 1, source: null, contractPrice: sessionStorage.getItem('costScenario') === 'yes' ? '1000' : '', rows: { work: [{ id: 1, stableId: 'work:1', description: 'Work', quantity: '2', unit: 'm2', rate: '100', purchaser: '' }], labor: [], materials: [], transport: [], other: [] } } }
const scenario = sessionStorage.getItem('scenario')
if (scenario) {
  estimate.document.contractPrice = '1000'
  if (scenario !== 'materials') {
    const document = estimate.document as any
    document.rows.work[0].costs = { materials: '5', delivery: '0', labor: '0', other: '0' }; document.rows.work[0].materialPayer = 'contractor'
    document.rows.materials = [{ id: 2, description: 'Additional', quantity: '1', unit: 'ks', rate: '10', purchaser: 'contractor' }]
    document.rows.labor = [{ id: 3, description: 'Labor', quantity: '1', unit: 'h', rate: '10', purchaser: '' }]
    document.rows.transport = [{ id: 4, description: 'Delivery', quantity: '', unit: '', rate: '10', purchaser: '' }]
    document.rows.other = [{ id: 5, description: 'Other', quantity: '', unit: '', rate: '10', purchaser: '' }]
    document.materialsReview = scenario === 'review' ? '' : materialReviewKey(normalizeWorkingEstimate(document).rows)
    document.costForecast = { equipment: '1', subcontracting: '2', overhead: '3', reserve: scenario === 'reserve' ? '' : '4' }
    if (scenario === 'transport') document.rows.transport = []
    document.costReviews = Object.fromEntries(['transport', 'labor', 'other'].map(section => [section, workCostReviewKey(normalizeWorkingEstimate(document).rows, section as 'transport' | 'labor' | 'other')]))
  }
}
const client = {
  from: (table: string) => ({ select: () => { const chain = { eq: () => chain, or: async () => ({ data: [], error: null }), order: async () => ({ data: table === 'projects' ? [project] : [], error: null }), maybeSingle: async () => ({ data: table === 'projects' ? project : table === 'project_working_estimates' ? estimate : null, error: null }) }; return chain } }),
  functions: { invoke: async (_name: string, options: { body: { projectId: string; locale: string } }) => { sessionStorage.setItem('analysisBody', JSON.stringify(options.body)); if (sessionStorage.getItem('failAnalysis') === 'yes') { sessionStorage.removeItem('failAnalysis'); return { data: null, error: new Error('test') } }; return { data: { revision: 1, analysis: { conclusion: 'Summary', incomplete: [{ message: 'Missing', rowIds: ['work:1'] }], duplicates: [], financialRisks: [], recommendations: [] } }, error: null } } },
  rpc: async (name: string, args: { p_expected_revision: number; p_document: typeof estimate.document }) => {
    if (name !== 'save_project_working_estimate') throw new Error('Unexpected RPC')
    const mode = sessionStorage.getItem('mode')
    sessionStorage.setItem('calls', String(Number(sessionStorage.getItem('calls') || 0) + 1))
    await new Promise(resolve => setTimeout(resolve, 250))
    if (mode === 'conflict') { estimate = structuredClone(estimate); estimate.revision++; estimate.document.rows.work[0].rate = '777'; return { data: null, error: { code: '40001' } } }
    if (mode === 'error') return { data: null, error: { code: '500' } }
    estimate = { revision: args.p_expected_revision + 1, document: structuredClone(args.p_document) }
    return { data: [{ revision: estimate.revision }], error: null }
  },
}
createRoot(document.getElementById('root')!).render(<Dashboard identity={{ tenantId: 'test', companyName: 'Test', userId: 'test' }} client={client as never} onSignOut={() => { document.body.dataset.signedOut = 'yes' }} />)
