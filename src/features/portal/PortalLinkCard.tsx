/* Owner: give a customer (object) or a worker (crew member) their own page by link.
   The raw link is shown only right after it is made (the database keeps only a hash): to resend later, make a new one —
   the old one stops working. The person enters the last 4 digits of the phone saved here. */
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { phoneDigits, portalUrl, shareText } from '../../domain/portal'
import './portal.css'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; kind: 'customer' | 'worker'; targetId: string; name: string; phone: string | null; t?: (ua: string) => string }
type Active = { id: string; created_at: string; expires_at: string } | null

const date = (iso: string) => new Date(iso).toLocaleDateString('cs-CZ')

export function PortalLinkCard({ client, kind, targetId, name, phone, t = s => s }: Props) {
  const [active, setActive] = useState<Active>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [version, setVersion] = useState(0)
  const digits = phoneDigits(phone)

  useEffect(() => {
    let live = true
    client.from('portal_links').select('id,created_at,expires_at').eq(kind === 'customer' ? 'project_id' : 'member_id', targetId).is('revoked_at', null).order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => { if (live) setActive(((data ?? []) as NonNullable<Active>[])[0] ?? null) })
    return () => { live = false }
  }, [client, kind, targetId, version])

  async function create() {
    setBusy(true); setMsg('')
    const { data, error } = await (client.rpc.bind(client) as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }>)('create_portal_link', { p_kind: kind, p_target: targetId })
    setBusy(false)
    if (error || typeof data !== 'string') {
      setMsg(String(error?.message ?? '').includes('no_phone') ? (kind === 'customer' ? t('Спершу додайте телефон замовника в «Бриф» — за ним він увійде.') : t('Спершу додайте телефон у профілі працівника — за ним він увійде.')) : t('Не вдалося створити посилання. Спробуйте ще раз.'))
      return
    }
    setUrl(portalUrl(window.location.origin, window.location.pathname, data)); setVersion(v => v + 1)
  }
  async function revoke() {
    if (!active) return
    setBusy(true)
    await (client.rpc.bind(client) as unknown as (f: string, a: Record<string, unknown>) => Promise<unknown>)('revoke_portal_link', { p_link_id: active.id })
    setBusy(false); setUrl(null); setMsg(t('Посилання вимкнено. Сторінка більше не відкривається.')); setVersion(v => v + 1)
  }
  async function copy() {
    if (!url) return
    try { await navigator.clipboard.writeText(shareText(kind, name, url)); setMsg(t('Скопійовано: текст і посилання.')) } catch { setMsg(t('Скопіюйте посилання вручну.')) }
  }

  const text = url ? encodeURIComponent(shareText(kind, name, url)) : ''
  return <div className="portal-link" data-component="PortalLinkCard">
    <div className="portal-link-h"><b>{kind === 'customer' ? t('Сторінка для замовника') : t('Графік у телефоні працівника')}</b>
      <span>{kind === 'customer' ? t('Замовник бачить кошторис, може погодити його, бачить рахунки, реквізити й оплати.') : t('Працівник бачить, де й коли працює наступні 2 тижні.')}</span></div>
    {!digits && <p className="portal-link-need">{kind === 'customer' ? t('Немає телефону замовника. Додайте його в «Бриф»: за останніми 4 цифрами він увійде.') : t('Немає телефону. Додайте його в профілі: за останніми 4 цифрами працівник увійде.')}</p>}
    {url ? <>
      <input className="portal-link-url" readOnly value={url} aria-label={t('Посилання')} onFocus={e => e.currentTarget.select()} />
      <div className="portal-link-actions">
        {digits && <a className="plk-btn" href={`https://wa.me/${digits}?text=${text}`} target="_blank" rel="noreferrer">WhatsApp</a>}
        <a className="plk-btn" href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${text}`} target="_blank" rel="noreferrer">Telegram</a>
        {digits && <a className="plk-btn" href={`sms:+${digits}?body=${text}`}>SMS</a>}
        <button type="button" className="plk-btn" onClick={() => void copy()}>{t('Копіювати')}</button>
      </div>
      <small>{t('Посилання показується лише зараз. Пізніше можна створити нове: старе тоді перестане діяти.')}</small>
    </> : <div className="portal-link-actions">
      <button type="button" className="plk-btn primary" disabled={busy || !digits} onClick={() => void create()}>{active ? t('Створити нове посилання') : t('Створити посилання')}</button>
      {active && <button type="button" className="plk-btn" disabled={busy} onClick={() => void revoke()}>{t('Вимкнути доступ')}</button>}
      {active && <small>{t('Діє з')} {date(active.created_at)} {t('до')} {date(active.expires_at)}</small>}
    </div>}
    {msg && <p className="portal-link-msg" role="status">{msg}</p>}
  </div>
}
