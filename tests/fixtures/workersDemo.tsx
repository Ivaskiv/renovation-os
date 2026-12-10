import { createRoot } from 'react-dom/client'
import WorkersDemoPage from '../../src/features/crew/WorkersDemoPage'
import '../../src/theme.css'

const rows = [
  { code: 'zednik', name_uk: 'Муляр', name_cs: 'Zedník', status: 'APPROVED' },
  { code: 'pending', name_uk: 'Чернетка', name_cs: 'Návrh', status: 'DRAFT' },
]
const client = {
  from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range: async () => ({ data: rows, error: null }) }) }) }) }),
  rpc: async (_name: string, args: { p_name_uk: string; p_name_cs: string }) => {
    if (args.p_name_uk === 'Помилка') return { data: null, error: { code: 'offline' } }
    if (args.p_name_uk === 'Дублікат') return { data: null, error: { code: '23505' } }
    const row = { code: 'custom_test', name_uk: args.p_name_uk, name_cs: args.p_name_cs, status: 'DRAFT' }
    rows.push(row)
    return { data: row, error: null }
  },
}
createRoot(document.getElementById('root')!).render(<WorkersDemoPage client={client as never} tenantId="test" language={new URLSearchParams(location.search).get('lang') === 'cz' ? 'cz' : 'ua'} />)
