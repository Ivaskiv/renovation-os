import { useState } from 'react'
import type { Language } from '../estimates'
import { authClient } from '../../shared/lib/supabase/client'

export function useAuthForm() {
  const [language, setLanguage] = useState<Language>('ua')
  const [register, setRegister] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [confirmation, setConfirmation] = useState(false)
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!authClient || busy) return
    setBusy(true); setError(false); setConfirmation(false)
    try {
      const result = register ? await authClient.auth.signUp({ email, password }) : await authClient.auth.signInWithPassword({ email, password })
      if (result.error) setError(true)
      else if (register && !result.data.session) setConfirmation(true)
      setPassword('')
    } catch { setError(true) } finally { setBusy(false) }
  }
  async function tryAsGuest() {
    if (!authClient || busy) return
    setBusy(true); setError(false); setConfirmation(false)
    try { const result = await authClient.auth.signInAnonymously(); if (result.error) setError(true) } catch { setError(true) } finally { setBusy(false) }
  }
  return { tryAsGuest, language, setLanguage, register, setRegister, email, setEmail, password, setPassword, busy, error, setError, confirmation, setConfirmation, submit }
}
