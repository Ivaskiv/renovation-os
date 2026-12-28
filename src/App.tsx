import { AuthBoundary } from './features/auth/AuthBoundary'
import { PortalPage } from './features/portal/PortalPage'
import { tokenFromHash } from './domain/portal'
import './App.css'

/* A link from the owner (#portal=<token>) opens the customer/worker page without an account. */
function App() {
  const token = typeof window === 'undefined' ? null : tokenFromHash(window.location.hash)
  return token ? <PortalPage token={token} /> : <AuthBoundary />
}

export default App
