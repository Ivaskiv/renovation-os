// OBJECT-PARITY-01 fixture: the live Dashboard with a mocked Supabase client holding the preview's sample object
// («Тестова ставба») in the persisted WorkingEstimate shape. Test data only; never shipped.
import { createRoot } from 'react-dom/client'
import { Dashboard } from '../../src/app/Dashboard'
import '../../src/index.css'
import '../../src/App.css'

const params = new URLSearchParams(location.search)
const id = '26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5'
const project = { id, tenant_id: 'test', name: 'Тестова ставба', estimate_version: 1, estimate_status: params.get('status') ?? 'draft', work_status: 'not_started', approved_contract_cents: params.get('status') === 'approved' ? 16210500 : null, customer_name: 'Клієнт1', state: 'DRAFT', archived_at: null, archive_revision: 0 }
const brief = { id, tenant_id: 'test', brief_revision: 1, customer_contact: params.get('contact') ?? null, project_address: null, project_type: null, work_description: null, measurements: { area_m2: 39, rooms: 4 }, customer_budget: 350000, customer_budget_currency: 'CZK', material_purchasing_responsibility: 'we', delivery_responsibility: 'we', requested_start_date: '2026-12-01', requested_end_date: '2027-02-01' }
let n = 0
const row = (description: string, quantity: string, unit: string, rate: string, mat?: [string, 'contractor' | 'client']) => ({ id: n++, stableId: 'row:' + n, kind: 'item', description, quantity, unit, rate, purchaser: '', ...(mat ? { costs: { materials: mat[0] }, materialPayer: mat[1] } : {}) })
const section = (description: string) => ({ id: n++, stableId: 'sec:' + n, kind: 'section', description, quantity: '', unit: '', rate: '', purchaser: '' })
const cost = (description: string, rate: string, purchaser: string) => ({ id: n++, stableId: 'cost:' + n, description, quantity: '1', unit: '', rate, purchaser })
const empty = params.get('empty') === '1'
const work = empty ? [] : [
  section('Демонтаж і підготовка'), row('Демонтаж старої плитки', '20', 'м²', '350', ['1200', 'contractor']), row('Підготовка стін', '90', 'м²', '180'), row('Вивіз сміття', '', 'паушально', '11500'),
  section('Електрика і сантехніка'), row('Прокладка кабелю', '120', 'м.п.', '95', ['1400', 'contractor']), row('Розетки та вимикачі', '28', 'шт', '450'), row('Заміна стояків', '4', 'шт', '2850'), row('Підключення сантехприладів', '5', 'шт', '1535'),
  section('Оздоблення і завершення'), row('Шпаклівка стін', '180', 'м²', '140', ['900', 'contractor']), row('Фарбування', '180', 'м²', '95', ['900', 'contractor']), row('Укладання плитки', '39', 'м²', '780', ['12000', 'client']), row('Монтаж плінтусів', '120', 'м.п.', '85'), row('Прибирання після робіт', '', 'паушально', '1410'),
]
const document = { version: 1, source: null, contractPrice: '', rows: { work,
  materials: empty ? [] : [cost('Плитка, клей, затірка', '36400', 'contractor'), cost('Кабель і електрофурнітура', '14800', 'contractor'), cost('Фарба і шпаклівка', '9600', 'contractor'), cost('Сантехприлади (купує замовник)', '12000', 'client')],
  transport: empty ? [] : [cost('Доставка матеріалів', '4500', 'contractor')],
  labor: empty ? [] : [cost('Бригада демонтажу', '14000', 'contractor'), cost('Електрики', '17500', 'contractor'), cost('Плиточники', '21000', 'contractor')],
  other: empty ? [] : [cost('Контейнер для сміття', '5800', 'contractor')] } }
let revision = 1
;(window as unknown as { saves: unknown[] }).saves = []
const dnaRows = params.get('dna') === '1' ? [
  { id: 'dna1', ua: 'Демонтаж і підготовка', cs: 'Demolice a příprava', source: 'owner', verified: true, updated_at: '1' },
  { id: 'dna2', ua: 'Демонтаж старої плитки', cs: 'Odstranění staré dlažby', source: 'ai', verified: false, updated_at: '2' },
  { id: 'dna3', ua: 'Плитка, клей, затірка', cs: '', source: 'ai', verified: false, updated_at: '3' },
] : []
const client = {
  functions: { invoke: async () => ({ data: null, error: { context: new Response(JSON.stringify({ error: 'provider_not_configured' }), { status: 503 }) } }) },
  from: (table: string) => ({ select: () => { let projectId = ''; const chain = { eq: (column: string, value: string) => { if (column === 'id') projectId = value; return chain }, or: async () => ({ data: [], error: null }),
    order: () => chain, range: async () => ({ data: table === 'tenant_dna_terms' ? dnaRows : [], error: null }), then: (resolve: (value: unknown) => void) => resolve({ data: table === 'projects' ? [project] : [], error: null }),
    maybeSingle: async () => ({ data: table === 'projects' ? (projectId === id ? { ...project, ...brief } : null) : table === 'project_working_estimates' ? { revision, document } : null, error: null }) }; return chain } }),
  rpc: async (name: string, params: Record<string, unknown>) => { (window as unknown as { saves: unknown[] }).saves.push({ name, params }); if (name === 'save_project_working_estimate') { revision++; return { data: [{ revision }], error: null } } return { data: null, error: { message: 'unsupported' } } },
  auth: { getUser: async () => ({ data: { user: { id: 'test' } }, error: null }) },
}
createRoot(window.document.getElementById('root')!).render(<Dashboard identity={{ tenantId: 'test', companyName: 'Test company', userId: 'test' }} client={client as never} onSignOut={() => {}} />)
