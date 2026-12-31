/* TG-SIGNUP: what a Telegram user sees before the app knows them. Two ways in, both without leaving Telegram:
   «Створити мою фірму» (request → approval → Рулетка writes) or «У мене вже є акаунт» (password once → linked).
   Workers come by the owner's invite. Rules and texts: src/domain/miniApp.ts. */
import { useState } from 'react'
import { authClient } from '../shared/lib/supabase/client'
import { gateNotice, readMiniAuth } from '../domain/miniApp'
import assistant from '../../references/renovation-ai-assistant-png.png'
import './miniapp.css'

const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env
type Props = { initData: string; ua: boolean; state: 'none' | 'pending' | 'rejected'; company: string; onSignedIn: () => void }

async function post(body: Record<string, unknown>, jwt?: string) {
  const res = await fetch((env.VITE_SUPABASE_URL ?? '') + '/functions/v1/miniapp-auth', { method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) }, body: JSON.stringify(body) })
  return readMiniAuth(await res.json().catch(() => null))
}

export function MiniAppGate({ initData, ua, state: initial, company: initialCompany, onSignedIn }: Props) {
  const L = (u: string, c: string) => (ua ? u : c)
  const [state, setState] = useState(initial), [company, setCompany] = useState(initialCompany)
  const [mode, setMode] = useState<'choose' | 'create' | 'login'>('choose'), [name, setName] = useState('')
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('')

  async function create() {
    setBusy(true); setNotice('')
    try {
      const r = await post({ initData, action: 'register', company: name.trim() })
      if (r.kind === 'owner') { onSignedIn(); return }
      if (r.kind === 'pending' || r.kind === 'rejected') { setState(r.kind); setCompany(r.company) }
      else setNotice(gateNotice(r.kind === 'none' ? r.status : undefined, ua) ?? L('Не вдалося. Спробуйте ще раз.', 'Nepovedlo se. Zkuste to znovu.'))
    } catch { setNotice(L('Немає зв’язку. Спробуйте ще раз.', 'Bez připojení. Zkuste to znovu.')) } finally { setBusy(false) }
  }
  async function login() {
    setBusy(true); setNotice('')
    try {
      const r = await authClient?.auth.signInWithPassword({ email: email.trim(), password })
      const jwt = r && !r.error ? r.data.session?.access_token : undefined
      if (!jwt) { setNotice(gateNotice('unauthorized', ua) ?? ''); return }
      const link = await post({ initData, action: 'link' }, jwt)
      const status = link.kind === 'none' ? link.status : undefined
      if (status === 'linked') { onSignedIn(); return }
      await authClient?.auth.signOut()
      setNotice(gateNotice(status, ua) ?? L('Не вдалося підключити. Спробуйте ще раз.', 'Připojení se nezdařilo. Zkuste to znovu.'))
    } catch { setNotice(L('Немає зв’язку. Спробуйте ще раз.', 'Bez připojení. Zkuste to znovu.')) } finally { setBusy(false) }
  }

  return <main className="miniapp-gate mg">
    <img src={assistant} alt="" />
    {state === 'pending' ? <>
      <h1>{L('Заявку надіслано ⏳', 'Žádost odeslána ⏳')}</h1>
      <p>{L(`Фірма «${company}» чекає на активацію: сьогодні дуже багато нових фірм, тож цю перевіряємо вручну. Я напишу сюди, щойно буде готово.`, `Firma „${company}“ čeká na aktivaci: dnes je hodně nových firem, tuto kontrolujeme ručně. Napíšu sem, jakmile bude hotovo.`)}</p>
      <button type="button" className="mg-primary" onClick={onSignedIn}>{L('Перевірити ще раз', 'Zkontrolovat znovu')}</button>
    </> : state === 'rejected' ? <>
      <h1>{L('Заявку не схвалено', 'Žádost nebyla schválena')}</h1>
      <p>{L(`Фірму «${company}» не активовано. Якщо це помилка — напишіть нам.`, `Firma „${company}“ nebyla aktivována. Pokud jde o omyl, napište nám.`)}</p>
    </> : mode === 'create' ? <form className="mg-card" onSubmit={e => { e.preventDefault(); void create() }}>
      <h1>{L('Ваша фірма', 'Vaše firma')}</h1>
      <p>{L('Як вона називається? Ці дані побачать ваші замовники у кошторисах.', 'Jak se jmenuje? Tento název uvidí zákazníci v rozpočtech.')}</p>
      <input value={name} onChange={e => setName(e.target.value)} maxLength={160} autoFocus placeholder={L('Напр. Stavby Novák s.r.o.', 'Např. Stavby Novák s.r.o.')} aria-label={L('Назва фірми', 'Název firmy')} />
      <button type="submit" className="mg-primary" disabled={busy || name.trim().length < 2}>{busy ? L('Надсилаю…', 'Odesílám…') : L('Створити фірму', 'Vytvořit firmu')}</button>
      <button type="button" className="mg-link" onClick={() => setMode('choose')}>← {L('Назад', 'Zpět')}</button>
    </form> : mode === 'login' ? <form className="mg-card" onSubmit={e => { e.preventDefault(); void login() }}>
      <h1>{L('Вхід один раз', 'Přihlášení jednou')}</h1>
      <p>{L('Увійдіть своїм email і паролем — і далі я впізнаватиму вас без пароля.', 'Přihlaste se e-mailem a heslem — pak vás poznám bez hesla.')}</p>
      <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="email@firma.cz" aria-label="Email" />
      <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" placeholder={L('Пароль', 'Heslo')} aria-label={L('Пароль', 'Heslo')} />
      <button type="submit" className="mg-primary" disabled={busy || !email.trim() || !password}>{busy ? L('Підключаю…', 'Připojuji…') : L('Увійти й підключити', 'Přihlásit a připojit')}</button>
      <button type="button" className="mg-link" onClick={() => setMode('choose')}>← {L('Назад', 'Zpět')}</button>
    </form> : <>
      <h1>{L('Привіт! Я Рулетка 👋', 'Ahoj! Jsem Metrinka 👋')}</h1>
      <p>{L('Кошториси, прибуток, бригада й рахунки — усе тут, у Telegram.', 'Rozpočty, zisk, parta a faktury — vše tady v Telegramu.')}</p>
      <div className="mg-choices">
        <button type="button" className="mg-primary" onClick={() => setMode('create')}>🏗 {L('Створити мою фірму', 'Vytvořit moji firmu')}</button>
        <button type="button" className="mg-secondary" onClick={() => setMode('login')}>🔑 {L('У мене вже є акаунт', 'Už mám účet')}</button>
      </div>
      <p className="mg-small">👷 {L('Працівник? Попросіть у власника запрошення — це одне посилання.', 'Pracovník? Požádejte majitele o pozvánku — je to jeden odkaz.')}</p>
    </>}
    {notice && <p className="mg-notice" role="alert">{notice}</p>}
  </main>
}
