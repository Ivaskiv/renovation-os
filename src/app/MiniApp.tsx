/* MINIAPP-01: the same app inside Telegram. Loads Telegram's script, expands to full screen with Telegram colours,
   signs in by Telegram's signature (no password): owner → their workspace, worker → their own portal. */
import { useEffect, useState } from 'react'
import { AuthBoundary } from '../features/auth/AuthBoundary'
import { PortalPage } from '../features/portal/PortalPage'
import { authClient } from '../shared/lib/supabase/client'
import { readMiniAuth, type MiniAuth } from '../domain/miniApp'
import { MiniAppGate } from './MiniAppGate'
import assistant from '../../references/renovation-ai-assistant-png.png'

type TgWebApp = { initData: string; initDataUnsafe?: { user?: { language_code?: string } }; ready: () => void; expand: () => void; setHeaderColor?: (c: string) => void; setBackgroundColor?: (c: string) => void; disableVerticalSwipes?: () => void; colorScheme?: string }
declare global { interface Window { Telegram?: { WebApp?: TgWebApp } } }
const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env

function loadTelegram(): Promise<TgWebApp | null> {
  if (window.Telegram?.WebApp) return Promise.resolve(window.Telegram.WebApp)
  return new Promise(done => {
    const s = document.createElement('script'); s.src = 'https://telegram.org/js/telegram-web-app.js'; s.async = true
    s.onload = () => done(window.Telegram?.WebApp ?? null); s.onerror = () => done(null)
    document.head.appendChild(s)
  })
}

export function MiniApp() {
  const [state, setState] = useState<'loading' | MiniAuth['kind'] | 'error'>('loading'), [session, setSession] = useState('')
  const [initData, setInitData] = useState(''), [company, setCompany] = useState(''), [ua, setUa] = useState(true), [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    void (async () => {
      const tg = await loadTelegram()
      if (!live) return
      if (!tg?.initData) { setState('error'); return }
      setInitData(tg.initData); setUa(!/^(cs|sk)/i.test(tg.initDataUnsafe?.user?.language_code ?? ''))
      tg.ready(); tg.expand(); tg.setHeaderColor?.('#17392b'); tg.setBackgroundColor?.('#f6f7f4'); tg.disableVerticalSwipes?.()
      document.documentElement.classList.add('in-telegram')
      history.replaceState(null, '', location.pathname)     // drop #tgWebAppData so the app's own hash routing starts clean
      try {
        const res = await fetch((env.VITE_SUPABASE_URL ?? '') + '/functions/v1/miniapp-auth', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '' }, body: JSON.stringify({ initData: tg.initData }) })
        const who = readMiniAuth(await res.json().catch(() => null))
        if (!live) return
        if (who.kind === 'owner') {
          const r = await authClient?.auth.verifyOtp({ token_hash: who.token_hash, type: 'magiclink' })
          if (!live) return
          setState(r && !r.error ? 'owner' : 'error')
        } else if (who.kind === 'worker') { setSession(who.session); setState('worker') }
        else if (who.kind === 'pending' || who.kind === 'rejected') { setCompany(who.company); setState(who.kind) }
        else setState('none')
      } catch { if (live) setState('error') }
    })()
    return () => { live = false }
  }, [attempt])

  if (state === 'owner') return <AuthBoundary />
  if (state === 'worker') return <PortalPage token="telegram" session={session} />
  if (state === 'none' || state === 'pending' || state === 'rejected') return <MiniAppGate initData={initData} ua={ua} state={state} company={company} onSignedIn={() => { setState('loading'); setAttempt(a => a + 1) }} />
  return <main className="miniapp-gate">
    <img src={assistant} alt="" />
    {state === 'loading' ? <p>Відкриваю RENOVATION OS…</p>

      : <><h1>Не вдалося відкрити</h1><p>Закрийте й відкрийте застосунок ще раз. Якщо не допомагає — увійдіть на сайті з паролем.</p></>}
  </main>
}
