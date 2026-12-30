import type { createClient } from '@supabase/supabase-js'
import { authCopy } from './authorization'
import { useState } from 'react'
import { CompanyActivationForm } from '../company/CompanyActivationForm'
import { ForgotPasswordForm } from './PasswordRecovery'
import { recoveryCopy } from './recoveryCopy'
import { guestCopy } from '../../domain/guest'
import '../guest/guest.css'

type AuthScreenProps = { form: ReturnType<typeof import('./useAuthForm').useAuthForm>; view: ReturnType<typeof import('./authorization').authView>; client: ReturnType<typeof createClient> | null; signOut: () => void; retryAccess: () => void }
export function AuthScreen({ form, view, client: authClient, signOut, retryAccess }: AuthScreenProps) {
  const { tryAsGuest, language, setLanguage, register, setRegister, email, setEmail, password, setPassword, busy, error, setError, confirmation, setConfirmation, submit } = form
  const c = authCopy[language]
  const [forgot, setForgot] = useState(false)
  const g = guestCopy[language]
  return <div className="auth-page" lang={language === 'ua' ? 'uk' : 'cs'}><main className="auth-card"><div className="auth-header"><strong>RENOVATION OS</strong><div className="languages" aria-label="Language"><button type="button" className={language === 'ua' ? 'selected' : ''} aria-pressed={language === 'ua'} onClick={() => setLanguage('ua')}>UA</button><button type="button" className={language === 'cz' ? 'selected' : ''} aria-pressed={language === 'cz'} onClick={() => setLanguage('cz')}>CZ</button></div></div><h1>{register && view === 'login' ? c.register : c.title}</h1>
    {view === 'config' && <p role="alert">{c.config}</p>}
    {(view === 'loading' || view === 'revalidating') && <p role="status">{c.loading}</p>}
    {view === 'noCompany' && authClient && <><CompanyActivationForm language={language} client={authClient} /><button type="button" className="auth-secondary" onClick={signOut}>{c.signOut}</button></>}
    {view === 'forbidden' && <><p role="status">{c.forbidden}</p><button type="button" className="auth-secondary" onClick={signOut}>{c.signOut}</button></>}
    {view === 'guestBusy' && <><p role="alert">{g.busy}</p><button type="button" className="auth-secondary" onClick={signOut}>{c.signOut}</button></>}
    {view === 'error' && <><p role="alert">{c.membership}</p><button type="button" className="auth-primary" onClick={retryAccess}>{c.retry}</button><button type="button" className="auth-secondary" onClick={signOut}>{c.signOut}</button></>}
    {view === 'login' && forgot && authClient && <ForgotPasswordForm client={authClient} language={language} initialEmail={email} onBack={() => setForgot(false)} />}
    {view === 'login' && !forgot && <><form onSubmit={event => void submit(event)}><label>{c.email}<input type="email" required autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="name@firma.cz" value={email} onChange={event => setEmail(event.target.value.trim())} /></label><label>{c.password}<input type="password" required autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} /></label>{error && <p className="auth-error" role="alert">{c.error}</p>}{confirmation && <p role="status">{c.confirmation}</p>}<button className="auth-primary" type="submit" disabled={busy}>{busy ? c.loading : register ? c.submitRegister : c.submitLogin}</button></form><button type="button" className="auth-secondary" onClick={() => { setRegister(!register); setError(false); setConfirmation(false) }}>{register ? c.toggleLogin : c.toggleRegister}</button>{!register && authClient && <button type="button" className="auth-link" onClick={() => { setForgot(true); setError(false) }}>{recoveryCopy[language].forgot}</button>}{authClient && <div className="auth-guest"><button type="button" className="auth-guest-btn" disabled={busy} onClick={() => void tryAsGuest()}>{g.try}</button><p>{g.tryHint}</p></div>}</>}
  </main></div>
}
