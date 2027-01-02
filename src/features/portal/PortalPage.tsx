import { setAutoTranslate } from '../../shared/i18n/autoTranslate'
import { useCzScreen } from '../../shared/i18n/useCzScreen'
/* Page for a customer or a worker who opened the owner's link (#portal=<token>). No account:
   last 4 digits of their phone → a session kept on this device. Czech by default, Ukrainian on request. */
import { PortalHandovers } from './PortalHandovers'
import { PortalMessages } from './PortalMessages'
import { FeedbackDialog } from '../feedback/FeedbackDialog'
import { WorkerIntro } from './WorkerIntro'
import { SubCabinet } from './SubCabinet'
import { PortalAddenda } from './PortalAddenda'
import { useEffect, useState } from 'react'
import { customerStep, groupWorks, invoiceState, sessionKey, msTitle, workerFortnight, compactFortnight, type CustomerView, type PortalView, type WorkerView } from '../../domain/portal'
import { portalCall, type Call } from './portalApi'
import './portal.css'

type Lang = 'cz' | 'ua'

const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* private mode */ } }
const kc = (cents: number) => Math.round(cents / 100).toLocaleString('cs-CZ') + ' Kč'
const day = (iso: string | null) => iso ? new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—'
const weekday = (iso: string, lang: Lang) => new Date(iso + 'T12:00:00Z').toLocaleDateString(lang === 'ua' ? 'uk-UA' : 'cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' })

export function PortalPage({ token, call = portalCall, today: fixedToday, session: given, initialLang }: { token: string; call?: Call; today?: string; session?: string; initialLang?: Lang }) {
  const [today] = useState(() => fixedToday ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }))
  const [lang, setLang] = useState<Lang>(() => initialLang ?? (read('ros-portal-lang') === 'ua' ? 'ua' : 'cz'))
  useCzScreen(lang)
  const L = (cz: string, ua: string) => lang === 'ua' ? ua : cz
  /* `session` comes from the Telegram Mini App (already proven by Telegram); otherwise from this device. */
  const [session, setSession] = useState<string | null>(() => given ?? read(sessionKey(token)))
  const [view, setView] = useState<PortalView | null>(null)
  const [feedback, setFeedback] = useState(false)
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const [digits, setDigits] = useState('')
  const [loginMsg, setLoginMsg] = useState('')
  const [version, setVersion] = useState(0)
  /* LIVE-01: what the owner did (payment, accepted stage, new deadline) appears without reopening the page:
     refresh when the page comes back to the screen and every 30 s while it is open. */
  useEffect(() => {
    if (!session || token === 'preview') return
    const again = () => { if (document.visibilityState === 'visible') setVersion(x => x + 1) }
    const t = setInterval(again, 30000)
    document.addEventListener('visibilitychange', again); window.addEventListener('focus', again)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again) }
  }, [session, token])
  /* I18N-02: words the dictionary does not know are translated by the AI through this page's session. */
  useEffect(() => {
    if (!session || token === 'preview') return
    setAutoTranslate(async (texts, to) => { const r = await call({ action: 'translate', session, texts, to }); return (r.translations ?? {}) as Record<string, string> })
    return () => setAutoTranslate(null)
  }, [session, call, token])

  useEffect(() => {
    if (!session) return
    let live = true
    call({ action: 'view', session }).then(v => {
      if (!live) return
      if (v.status === 'expired') { write(sessionKey(token), null); setSession(null); setView(null) } else if (v.status === 'ok') {
        setView(v as unknown as PortalView)
        /* LANG-01: the owner chose the customer's language; the customer's own choice on this device wins */
        if (!initialLang && !read('ros-portal-lang') && (v.client_lang === 'ua' || v.client_lang === 'cz')) setLang(v.client_lang)
      } else setState('error')
    }, () => { if (live) setState('error') })
    return () => { live = false }
  }, [session, token, call, version, initialLang])

  function switchLang(next: Lang) { setLang(next); write('ros-portal-lang', next) }
  async function login(e: React.FormEvent) {
    e.preventDefault(); setState('busy'); setLoginMsg('')
    const r = await call({ action: 'login', token, digits }).catch(() => ({ status: 'error' }) as Record<string, unknown>)
    setState('idle')
    if (r.status === 'ok' && typeof r.session === 'string') { write(sessionKey(token), r.session); setSession(r.session); return }
    setLoginMsg(r.status === 'wrong' ? L(`Číslice nesedí. Zbývá pokusů: ${r.left}.`, `Цифри не збігаються. Лишилось спроб: ${r.left}.`)
      : r.status === 'locked' ? L('Příliš mnoho pokusů. Zkuste to za 15 minut.', 'Забагато спроб. Спробуйте через 15 хвилин.')
      : r.status === 'invalid' ? L('Odkaz už neplatí. Požádejte o nový.', 'Посилання вже не діє. Попросіть нове.')
      : L('Nepodařilo se spojit. Zkuste to znovu.', 'Не вдалося з’єднатися. Спробуйте ще раз.'))
  }

  const head = <header className="pt-head"><div><p className="pt-company">{view && view.status === 'ok' ? view.company : 'Renovation OS'}</p></div>
    <div className="pt-lang" role="group" aria-label="Jazyk / Мова">{(['cz', 'ua'] as Lang[]).map(l => <button key={l} type="button" aria-pressed={lang === l} onClick={() => switchLang(l)}>{l.toUpperCase()}</button>)}</div></header>

  if (!session) return <main className="pt">{head}
    <form className="pt-card pt-login" onSubmit={e => void login(e)}>
      <h1>{L('Váš přístup', 'Ваш доступ')}</h1>
      <p>{L('Pro ochranu vašich údajů zadejte poslední 4 číslice svého telefonu.', 'Щоб захистити ваші дані, введіть останні 4 цифри свого телефону.')}</p>
      <input aria-label={L('Poslední 4 číslice telefonu', 'Останні 4 цифри телефону')} inputMode="numeric" autoComplete="off" maxLength={4} pattern="\d{4}" value={digits} placeholder="• • • •" onChange={e => setDigits(e.target.value.replace(/\D/g, '').slice(0, 4))} autoFocus />
      <button type="submit" className="pt-primary" disabled={digits.length !== 4 || state === 'busy'}>{state === 'busy' ? L('Ověřuji…', 'Перевіряю…') : L('Pokračovat', 'Далі')}</button>
      {loginMsg && <p className="pt-error" role="alert">{loginMsg}</p>}
      <small>{L('Na tomto zařízení zůstanete přihlášeni 90 dní.', 'На цьому пристрої вхід зберігається 90 днів.')}</small>
    </form></main>

  if (!view) return <main className="pt">{head}<p className="pt-card" role={state === 'error' ? 'alert' : 'status'}>{state === 'error' ? L('Nepodařilo se načíst. Obnovte stránku.', 'Не вдалося завантажити. Оновіть сторінку.') : L('Načítám…', 'Завантаження…')}</p></main>
  if (view.status !== 'ok') return null
  return <main className="pt">{head}{view.kind === 'customer' ? <Customer v={view} lang={lang} today={today} session={session} call={call} reload={() => setVersion(x => x + 1)} /> : <Worker v={view} lang={lang} today={today} session={session} call={call} reload={() => setVersion(x => x + 1)} />}
    <button type="button" className="pt-feedback" onClick={() => setFeedback(true)}>💬 {L('Napište nám — nápad, chyba nebo pochvala', 'Відгук — ідея, помилка чи похвала')}</button>
    {feedback && <FeedbackDialog lang={lang} onClose={() => setFeedback(false)} send={async f => {
      const r = await call({ action: 'feedback', session, kind: f.kind, rating: f.rating, body: f.body, page: view.kind }).catch(() => ({ status: 'error' }) as Record<string, unknown>)
      return r.status === 'ok' ? 'ok' : r.status === 'limit' ? 'limit' : 'error'
    }} />}</main>
}

function Customer({ v, lang, today, session, call, reload }: { v: CustomerView; lang: Lang; today: string; session: string; call: Call; reload: () => void }) {
  const L = (cz: string, ua: string) => lang === 'ua' ? ua : cz
  const [mode, setMode] = useState<'none' | 'reject'>('none')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const p = v.project, step = customerStep(p), groups = groupWorks(v.works)
  const open = v.invoices.filter(i => invoiceState(i, today) !== 'paid'), paid = v.invoices.filter(i => invoiceState(i, today) === 'paid')
  const account = v.pay_to?.iban || v.pay_to?.bank_account || ''
  const steps = [L('Rozpočet odeslán', 'Кошторис надіслано'), L('Rozpočet schválen', 'Кошторис погоджено'), L('Práce probíhají', 'Роботи тривають'), L('Hotovo', 'Готово')]
  async function decide(decision: 'approve' | 'reject') {
    setBusy(true); setMsg('')
    const r = await call({ action: 'decide', session, decision, comment }).catch(() => ({ status: 'error' }) as Record<string, unknown>)
    setBusy(false)
    if (r.status === 'ok') { setMode('none'); setComment(''); setMsg(decision === 'approve' ? L('Děkujeme, rozpočet je schválen.', 'Дякуємо, кошторис погоджено.') : L('Děkujeme, vaše připomínky jsme předali.', 'Дякуємо, ваші зауваження передано.')); reload(); return }
    setMsg(r.status === 'comment_required' ? L('Napište prosím, co změnit.', 'Напишіть, будь ласка, що змінити.') : r.status === 'not_waiting' ? L('Rozpočet už byl vyřízen.', 'Кошторис уже опрацьовано.') : L('Nepodařilo se odeslat. Zkuste to znovu.', 'Не вдалося надіслати. Спробуйте ще раз.'))
  }
  return <>
    <section className="pt-card"><h1>{p.name}</h1>{p.address && <p className="pt-muted">{p.address}</p>}
      <ol className="pt-steps">{steps.map((s, i) => <li key={s} className={i + 1 <= step ? 'done' : i + 1 === step + 1 ? 'next' : ''}><span>{i + 1 <= step ? '✓' : i + 1}</span>{s}</li>)}</ol>
      {msg && <p className="pt-ok" role="status">{msg}</p>}</section>

    <PortalAddenda list={v.addenda ?? []} lang={lang} session={session} call={call} reload={reload} />
    <PortalHandovers list={v.handovers ?? []} lang={lang} session={session} call={call} reload={reload} />
    <PortalMessages list={v.messages ?? []} company={v.company} lang={lang} session={session} call={call} reload={reload} />
    {open.length > 0 && <section className="pt-card"><h2>{L('K úhradě', 'До оплати')}</h2>
      <ul className="pt-invoices">{open.map(i => { const late = invoiceState(i, today) === 'overdue'
        return <li key={i.number} className={late ? 'late' : ''}><div><b>{i.title}</b><span>{L('Faktura', 'Рахунок')} {i.number} · {L('splatnost', 'оплатити до')} {day(i.due_on)}{late ? ' · ' + L('po splatnosti', 'прострочено') : ''}</span></div>
          <strong>{kc(i.amount_cents)}</strong>
          <dl>{account && <><dt>{L('Účet', 'Рахунок')}</dt><dd>{account}</dd></>}<dt>{L('Variabilní symbol', 'Варіабельний символ')}</dt><dd>{i.variable_symbol}</dd>{v.pay_to?.legal_name && <><dt>{L('Příjemce', 'Отримувач')}</dt><dd>{v.pay_to.legal_name}</dd></>}</dl></li> })}</ul></section>}

    <section className="pt-card"><div className="pt-row"><h2>{L('Rozpočet', 'Кошторис')}{p.estimate_version ? ' v' + p.estimate_version : ''}</h2>{p.price_cents ? <strong className="pt-price">{kc(p.price_cents)}</strong> : null}</div>
      {p.price_cents && v.tax_mode ? <p className="pt-muted">{v.tax_mode === 'NON_PAYER' ? L('Dodavatel není plátce DPH.', 'Виконавець не є платником ПДВ.') : v.tax_mode === 'STANDARD_12' ? L('Cena včetně DPH 12 %.', 'Ціна з ПДВ 12 %.') : v.tax_mode === 'STANDARD_21' ? L('Cena včetně DPH 21 %.', 'Ціна з ПДВ 21 %.') : v.tax_mode === 'REVERSE_CHARGE' ? L('Přenesená daňová povinnost.', 'Перенесений обов’язок ПДВ.') : L('DPH dle smlouvy.', 'ПДВ згідно з договором.')}</p> : null}
      {p.estimate_status === 'sent' && <div className="pt-decide">
        <p>{L('Prosíme o kontrolu a odpověď na rozpočet.', 'Перегляньте кошторис і дайте відповідь, будь ласка.')}</p>
        {mode === 'none' ? <div className="pt-actions"><button type="button" className="pt-primary" disabled={busy} onClick={() => void decide('approve')}>{L('Schvaluji rozpočet', 'Погоджую кошторис')}</button><button type="button" disabled={busy} onClick={() => setMode('reject')}>{L('Chci změny', 'Хочу зміни')}</button></div>
          : <div className="pt-reject"><textarea maxLength={1000} rows={4} value={comment} placeholder={L('Co chcete změnit?', 'Що ви хочете змінити?')} onChange={e => setComment(e.target.value)} autoFocus />
            <div className="pt-actions"><button type="button" className="pt-primary" disabled={busy || !comment.trim()} onClick={() => void decide('reject')}>{L('Odeslat připomínky', 'Надіслати зауваження')}</button><button type="button" onClick={() => setMode('none')}>{L('Zpět', 'Назад')}</button></div></div>}</div>}
      {groups.length === 0 ? <p className="pt-muted">{L('Rozpočet se připravuje.', 'Кошторис готується.')}</p> :
        groups.map(g => <div key={g.category} className="pt-group">{g.category && <h3><span>{g.category}</span><span>{kc(g.total * 100)}</span></h3>}
          <ul>{g.rows.map((w, i) => <li key={i}><span>{String(w.description ?? '')}</span><span className="pt-muted">{String(w.quantity ?? '').trim() ? `${w.quantity} ${String(w.unit ?? '')}` : ''}</span></li>)}</ul></div>)}</section>

    {paid.length > 0 && <section className="pt-card"><h2>{L('Zaplaceno', 'Оплачено')}</h2><ul className="pt-paid">{paid.map(i => <li key={i.number}><span>{i.title} · {i.number}</span><span>{kc(i.amount_cents)} · {day(i.paid_on)}</span></li>)}</ul></section>}
  </>
}

function Worker({ v, lang, today, session, call, reload }: { v: WorkerView; lang: Lang; today: string; session: string; call: Call; reload: () => void }) {
  const L = (cz: string, ua: string) => lang === 'ua' ? ua : cz
  const planned = v.days.filter(d => d.date >= today).length, ms = v.milestones ?? []
  return <><WorkerIntro lang={lang} />
    {ms.length > 0 && <SubCabinet v={v} lang={lang} today={today} session={session} call={call} reload={reload} />}
    <section className="pt-card">{ms.length === 0 && <h1>{L('Ahoj', 'Привіт')}, {v.name}</h1>}<p className="pt-muted">{L('Váš rozvrh na 14 dní', 'Ваш графік на 14 днів')}{planned === 0 && ms.length === 0 ? ' · ' + L('zatím nemáte naplánováno', 'поки роботу не заплановано') : ''}</p>
    {ms.some(m => m.due && m.status !== 'accepted') && <p className="pt-muted">{L('Vše hotovo do', 'Усе має бути готово до')} {day(ms.filter(m => m.due).map(m => m.due!).sort().at(-1)!)}</p>}
    <ul className="pt-days">{compactFortnight(workerFortnight(v.days, today, 14, ms)).map(({ from, to, days: [d] }) => <li key={from} className={d.work.length || d.due?.length || d.stage ? '' : 'pt-free'}><b>{weekday(from, lang)}{to !== from ? ' – ' + weekday(to, lang) : ''}</b>
      {d.work.length || d.due?.length || d.stage ? <span>{d.work.map(w => <span key={w.project} className="pt-work">{w.project}{w.address && <a href={'https://maps.google.com/?q=' + encodeURIComponent(w.address)} target="_blank" rel="noreferrer">{w.address}</a>}{w.note && <small>{w.note}</small>}</span>)}
        {d.due?.length ? d.due.map(m => <span key={m.title} className="pt-work">⏰ {L('termín', 'дедлайн')}: {msTitle(m.title, lang)}<small>{m.project}</small></span>)
          : d.stage && <span className="pt-work">🔧 {msTitle(d.stage.title, lang)}{ms.length === 0 && <small>{d.stage.project}{d.stage.address ? ' · ' + d.stage.address : ''}</small>}</span>}</span>
        : <span className="pt-muted">{d.weekend ? L('volno', 'вихідний') : L('zatím nic', 'поки нічого')}</span>}</li>)}</ul></section></>
}
