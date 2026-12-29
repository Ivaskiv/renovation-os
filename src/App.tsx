import { AuthBoundary } from './features/auth/AuthBoundary'
import { PortalPage } from './features/portal/PortalPage'
import { tokenFromHash } from './domain/portal'
import { launchedInTelegram } from './domain/miniApp'
import { MiniApp } from './app/MiniApp'
import './App.css'
import './styles/layout.css' // last: the page frame (src/styles/layout.css) wins over feature CSS

/* A link from the owner (#portal=<token>) opens the customer/worker page without an account.
   Opened from the Telegram bot (#tgWebAppData=…) → the Mini App signs in by Telegram's signature. */
function App() {
  if (typeof window !== 'undefined' && launchedInTelegram(window.location.hash, window.location.search)) return <MiniApp />
  const token = typeof window === 'undefined' ? null : tokenFromHash(window.location.hash)
  return token ? <PortalPage token={token} /> : <AuthBoundary />
}

export default App
