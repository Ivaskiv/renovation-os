import { createRoot } from 'react-dom/client'
import { Dashboard } from '../../src/app/Dashboard'
import '../../src/index.css'
import '../../src/App.css'

createRoot(document.getElementById('root')!).render(<Dashboard identity={{ tenantId: 'test', companyName: 'Test company', userId: 'test' }} client={null as never} onSignOut={() => {}} />)
