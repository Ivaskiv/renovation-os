import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ProjectsPanel } from '../../src/features/projects/ProjectsPanel'
import type { NavigationState } from '../../src/app/navigation'
import { materialReviewKey, normalizeWorkingEstimate } from '../../src/features/estimates/utils/estimate'
import '../../src/index.css'
import '../../src/App.css'
const project = { id: 'p', tenant_id: 't', name: 'Fixture', customer_name: 'Client', state: 'DRAFT' }
const row = (id: number, rate: string, quantity = '', purchaser = '') => ({ id, description: 'fixture', quantity, unit: '', rate, purchaser })
const fixtureDocument = { version: 1, source: null, contractPrice: '1000', rows: { work: [{ ...row(1, '9000', '1'), costs: { materials: '0', delivery: '0', labor: '0', other: '0' }, materialPayer: 'contractor' }], labor: [row(2, '500', '1')], materials: [row(3, '0', '1', 'contractor')], transport: [row(4, '0')], other: [row(5, '0')] }, costForecast: { equipment: '0', subcontracting: '0', overhead: '0', reserve: '0' } }
const confirmedDocument = normalizeWorkingEstimate(fixtureDocument)
confirmedDocument.materialsReview = materialReviewKey(confirmedDocument.rows)
const client = { from: (table: string) => ({ select: () => { const chain = { eq: () => chain, or: async () => ({ data: [], error: null }), order: async () => ({ data: [project], error: null }), maybeSingle: async () => ({ data: table === 'projects' ? project : table === 'project_working_estimates' ? { revision: 1, document: confirmedDocument } : null, error: null }) }; return chain } }), rpc: () => { throw new Error('Unexpected write') } }
function Fixture() {
  const [route, setRoute] = useState<NavigationState>({ section: 'projects', projectId: 'p', workspace: 'estimate', invalid: false })
  return <ProjectsPanel client={client as never} tenantId="t" userId="u" companyName="Test" language={new URLSearchParams(location.search).get('lang') === 'cz' ? 'cz' : 'ua'} openForm={false} closeForm={() => {}} route={route} onRoute={next => { setRoute(next); return true }} onDeleted={() => {}} />
}
createRoot(document.getElementById('root')!).render(<Fixture />)
