/* Password recovery: «Forgot password?» sends a reset link by email; the link opens the app in a recovery
   session (Supabase event PASSWORD_RECOVERY) and NewPasswordForm sets the new password. */
import { useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language } from '../estimates'
import { MIN_PASSWORD, recoveryCopy as copy, resetRedirect } from './recoveryCopy'

type Client = ReturnType<typeof createClient>
export function ForgotPasswordForm({ client, language, initialEmail, onBack }: { client: Client; language: Language; initialEmail: string; onBack: () => void }) {
  const c = copy[language]
  const [email, setEmail] = useState(initialEmail)
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'failed'>('idle')
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state === 'busy') return
    setState('busy')
    try {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: resetRedirect(window.location) })
      /* Same message whether the address exists or not: the form must not reveal who has an account. */
      setState(error && error.status !== 400 && error.status !== 422 ? 'failed' : 'sent')
    } catch { setState('failed') }
  }
  return <section aria-labelledby="reset-title">
    <h2 id="reset-title" className="auth-subtitle">{c.resetTitle}</h2>
    {state === 'sent' ? <p role="status">{c.sent}</p> : <form onSubmit={event => void send(event)}>
      <p className="auth-hint">{c.resetHint}</p>
      <label>{c.email}<input type="email" required autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="name@firma.cz" value={email} onChange={event => setEmail(event.target.value.trim())} /></label>
      {state === 'failed' && <p className="auth-error" role="alert">{c.failed}</p>}
      <button className="auth-primary" type="submit" disabled={state === 'busy'}>{state === 'busy' ? c.sending : c.send}</button>
    </form>}
    <button type="button" className="auth-secondary" onClick={onBack}>{c.back}</button>
  </section>
}

export function NewPasswordForm({ client, language, onDone }: { client: Client; language: Language; onDone: () => void }) {
  const c = copy[language]
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [problem, setProblem] = useState<'' | 'short' | 'mismatch' | 'saveFailed'>('')
  const [busy, setBusy] = useState(false)
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (password.length < MIN_PASSWORD) { setProblem('short'); return }
    if (password !== repeat) { setProblem('mismatch'); return }
    setBusy(true); setProblem('')
    try {
      const { error } = await client.auth.updateUser({ password })
      if (error) setProblem('saveFailed'); else { setPassword(''); setRepeat(''); onDone() }
    } catch { setProblem('saveFailed') } finally { setBusy(false) }
  }
  return <div className="auth-page recovery" role="dialog" aria-modal="true" aria-labelledby="new-password-title" lang={language === 'ua' ? 'uk' : 'cs'}><main className="auth-card">
    <div className="auth-header"><strong>RENOVATION OS</strong></div>
    <h1 id="new-password-title">{c.newTitle}</h1>
    <form onSubmit={event => void save(event)}>
      <p className="auth-hint">{c.newHint}</p>
      <label>{c.password}<input type="password" required autoComplete="new-password" minLength={MIN_PASSWORD} value={password} onChange={event => setPassword(event.target.value)} /></label>
      <label>{c.repeat}<input type="password" required autoComplete="new-password" value={repeat} onChange={event => setRepeat(event.target.value)} /></label>
      {problem && <p className="auth-error" role="alert">{c[problem]}</p>}
      <button className="auth-primary" type="submit" disabled={busy}>{busy ? c.saving : c.save}</button>
    </form>
  </main></div>
}
