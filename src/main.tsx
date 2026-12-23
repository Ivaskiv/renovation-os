import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { BuildStamp } from './app/BuildStamp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BuildStamp />
    <App />
  </StrictMode>,
)
