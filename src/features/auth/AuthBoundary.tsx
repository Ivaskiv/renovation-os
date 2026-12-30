import { useEffect, useRef, useState } from 'react'
import { Dashboard } from '../../app/Dashboard'
import { authClient } from '../../shared/lib/supabase/client'
import { authEventAccess, authView, resolveAccess, commitAccess } from './authorization'
import type { AccessResult } from './authorization'
import { AuthScreen } from './AuthScreen'
import { NewPasswordForm } from './PasswordRecovery'
import { useAuthForm } from './useAuthForm'

export function AuthBoundary() {
  const form = useAuthForm()
  const [access, setAccess] = useState<AccessResult>({ state: 'loading' })
  const generation = useRef(0)
  const [revision, setRevision] = useState(0)
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    if (!authClient) return
    const tracker = generation
    const { data } = authClient.auth.onAuthStateChange((event, session) => { if (event === 'PASSWORD_RECOVERY') setRecovery(true); tracker.current++; setAccess(previous => authEventAccess(previous, event, session?.user.id)); setRevision(value => value + 1) })
    return () => { tracker.current++; data.subscription.unsubscribe() }
  }, [])
  useEffect(() => {
    if (!authClient) return
    const tracker = generation
    const current = ++tracker.current
    resolveAccess(authClient).then(result => commitAccess(tracker, current, setAccess, result)).catch(() => commitAccess(tracker, current, setAccess, { state: 'error' }))
    return () => { if (tracker.current === current) tracker.current++ }
  }, [revision])
  function retryAccess() { generation.current++; setAccess({ state: 'loading' }); setRevision(value => value + 1) }
  function signOut() {
    if (!authClient) return
    const current = ++generation.current; setAccess({ state: 'loading' })
    void authClient.auth.signOut().then(({ error: signOutError }) => { if (signOutError) commitAccess(generation, current, setAccess, { state: 'error' }) }).catch(() => commitAccess(generation, current, setAccess, { state: 'error' }))
  }
  const retained = (access.state === 'owner' || access.state === 'revalidating') && authClient ? access.identity : null
  return <>{recovery && authClient && <NewPasswordForm client={authClient} language={form.language} onDone={() => setRecovery(false)} />}{retained && authClient && <div hidden={access.state !== 'owner'}><Dashboard key={`${retained.userId}:${retained.tenantId}`} client={authClient} onSignOut={signOut} onRegister={() => { form.setRegister(true); signOut() }} identity={retained} /></div>}{access.state !== 'owner' && <AuthScreen form={form} view={authView(Boolean(authClient), access.state)} client={authClient} signOut={signOut} retryAccess={retryAccess} />}</>
}
