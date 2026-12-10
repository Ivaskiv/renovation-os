import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { Calculator } from '../../src/features/estimates/components/EstimateWorkspace'
import { OrderDetails } from '../../src/features/projects/ProjectsPanel'
import type { ProjectBriefSummary } from '../../src/features/estimates/types'
import '../../src/index.css'
import '../../src/App.css'
const source = (row: number) => ({ sheet: 'Imported', row, type: 'ITEM', category: 'Walls', total: '', groupKey: 'wall-key' })
const item = (id: number, row: number, description: string) => ({ id, stableId: `import-${row}`, description, quantity: '2', unit: 'm2', rate: '100', purchaser: '', source: source(row) })
let saved = { revision: 1, document: { version: 1, source: null, contractPrice: '', rows: { work: [item(1, 5, 'First'), item(2, 6, 'Second'), { id: 3, stableId: 'import-7', kind: 'subtotal', description: 'Walls', quantity: '', unit: '', rate: '', purchaser: '', source: { sheet: 'Imported', row: 7, type: 'SUBTOTAL', category: '', total: '999', groupKey: 'wall-key' } }], labor: [], materials: [], transport: [], other: [] } } }
const params = new URLSearchParams(location.search)
if (params.has('demo03')) {
  saved.revision = 2
  saved.document.rows.work = [{ id: 1, stableId: 'row:1da2ee84-42e0-4105-ba7c-efc9b99c1a6f', description: 'uklid stavby', quantity: '44', unit: 'hod.', rate: '300', purchaser: '', category: 'Úklid' }] as typeof saved.document.rows.work
}
if (params.has('multiple')) {
  saved.document.rows.work.push({ ...item(4, 8, 'Other'), source: { ...source(8), groupKey: 'other-key' } })
}
if (params.has('ownerSample')) {
  const sample = [
    ['Demolice', 'TEST · Bourání obkladů · orientační', '24', 'hod.', '350'],
    ['Elektroinstalace', 'TEST · Elektroinstalace · orientační', '40', 'hod.', '550'],
    ['Instalatérské práce', 'TEST · Rozvody vody · orientační', '32', 'hod.', '550'],
    ['Omítky', 'TEST · Omítání stěn · orientační', '90', 'm²', '320'],
    ['Malování', 'TEST · Malování stěn · orientační', '120', 'm²', '100'],
    ['Úklid', 'TEST · Závěrečný úklid · orientační', '8', 'hod.', '300'],
  ]
  saved.document.rows.work = [
    ...sample.map(([category, description, quantity, unit, rate], index) => ({ id: index + 10, stableId: `test-${index}`, category, description, quantity, unit, rate, purchaser: '' })),
    { id: 1, stableId: 'original', description: 'uklid stavby', quantity: '44', unit: 'hod.', rate: '300', purchaser: '', category: 'Úklid' },
  ] as typeof saved.document.rows.work
}
const storageKey = `estimateGroupsSaved:${params.get('project') || 'p'}`
let catalogAttempts = 0
saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null') || saved
const client = {
  from: (table: string) => table === 'projects' ? { select: () => { const chain = { eq: () => chain, maybeSingle: async () => ({ data: { id: params.get('project') || 'p', tenant_id: 't', brief_revision: 0, customer_contact: null, project_address: null, project_type: null, work_description: null, measurements: { area_m2: 39, rooms: 4 }, customer_budget: 350000, customer_budget_currency: 'CZK', material_purchasing_responsibility: 'contractor', delivery_responsibility: 'contractor', requested_start_date: '2026-12-01', requested_end_date: '2027-02-01' }, error: null }) }; return chain } } : table === 'estimate_work_catalog'
    ? { select: () => ({ or: async () => ({ data: JSON.parse(localStorage.getItem('workItems') || '[{"id":"73fa64ec-e421-44df-9931-6d084edc83a6","tenant_id":null,"name":"perlinka a štuk","unit":"m²","context":null,"source":"byt Cakovice · B23/E23"}]'), error: null }), eq: (_: string, id: string) => ({ eq: () => ({ maybeSingle: async () => ({ data: JSON.parse(localStorage.getItem('workItems') || '[]').find((item: {id: string}) => item.id === id) ?? null, error: null }) }) }) }) }
    : table === 'estimate_category_dictionary'
    ? { select: () => ({ or: async () => { const data = JSON.parse(localStorage.getItem('categories') || '[{"name":"Shared"}]'); if (params.has('slowCatalog')) await new Promise(resolve => setTimeout(resolve, 1200)); if (params.has('failCatalogOnce') && catalogAttempts++ === 0) return { data: null, error: { message: 'failed' } }; return { data, error: null } } }) }
    : { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: saved, error: null }) }) }) }) },
  rpc: async (name: string, args: { p_document: typeof saved.document; p_expected_revision: number; p_name: string }) => {
    if (name === 'create_tenant_estimate_work_item') {
      const values = args as unknown as { p_name: string; p_creation_key: string; p_tenant_id: string }
      const items = JSON.parse(localStorage.getItem('workItems') || '[{"id":"73fa64ec-e421-44df-9931-6d084edc83a6","tenant_id":null,"name":"perlinka a štuk","unit":"m²","context":null,"source":"byt Cakovice · B23/E23"}]')
      let item = items.find((entry: { creation_key?: string }) => entry.creation_key === values.p_creation_key)
      if (!item) { item = { id: crypto.randomUUID(), tenant_id: values.p_tenant_id, name: values.p_name, creation_key: values.p_creation_key }; items.push(item); localStorage.setItem('workItems', JSON.stringify(items)) }
      if (localStorage.getItem('failWorkOnce') === 'yes') { localStorage.setItem('failWorkOnce', 'no'); return { data: null, error: { message: 'response lost' } } }
      return { data: [item], error: null }
    }
    if (name === 'create_estimate_category') {
      if (args.p_name === 'FAIL') return { data: null, error: { message: 'failed' } }
      const categories: { name: string }[] = JSON.parse(localStorage.getItem('categories') || '[{"name":"Shared"}]')
      const normalized = args.p_name.trim().replace(/\s+/g, ' ')
      const row = categories.find(entry => entry.name.toLowerCase() === normalized.toLowerCase()) || { name: normalized }
      if (!categories.includes(row)) { categories.push(row); localStorage.setItem('categories', JSON.stringify(categories)) }
      return { data: [row], error: null }
    }
    if (localStorage.getItem('saveStateTest')) {
      localStorage.setItem('estimateCalls', String(Number(localStorage.getItem('estimateCalls') || 0) + 1))
      if (localStorage.getItem('delay')) await new Promise(resolve => setTimeout(resolve, 350))
      const mode = localStorage.getItem('mode')
      if (mode === 'failure' || mode === 'conflict') return { data: null, error: { code: mode === 'conflict' ? '40001' : '500' } }
    }
    saved = { revision: args.p_expected_revision + 1, document: structuredClone(args.p_document) }; sessionStorage.setItem(storageKey, JSON.stringify(saved)); (window as unknown as { saved: unknown }).saved = saved; return { data: [{ revision: saved.revision }], error: null }
  }
}
function Fixture() {
  const [language, setLanguage] = useState<'ua' | 'cz'>(params.get('lang') === 'cz' ? 'cz' : 'ua')
  const [brief, setBrief] = useState<ProjectBriefSummary | null>(null)
  return <><p style={{ padding: 12, background: '#fff3cd' }}>TEST · Ilustrační hodnoty / Ілюстративні значення · ізольований приклад, не збережено в проєкті</p>{params.has('switchLocale') && <button type="button" onClick={() => setLanguage(value => value === 'ua' ? 'cz' : 'ua')}>Switch language</button>}{params.has('briefInfo') && <OrderDetails project={{ id: params.get('project') || 'p', tenant_id: 't', name: 'Test', customer_name: null, state: 'DRAFT' }} language={language} client={client as never} onBudget={setBrief} />}<Calculator language={language} client={client as never} tenantId="t" projectId={params.get('project') || 'p'} projectName="Test" customerBudget={params.has("briefInfo") ? brief : { amount: "350000", currency: "CZK" }} customerName={null} companyName="" workspaceView="estimate" /></>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
