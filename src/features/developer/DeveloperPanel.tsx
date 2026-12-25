/* Developer panel: company activation requests approved or rejected with a button.
   The server decides who may see it (is_platform_admin) and does the work (review_company_activation_request). */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language } from '../estimates'
import { rpc } from './service'

type Client = ReturnType<typeof createClient>
type Request = { id: string; company_name: string; requester_email: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; created_at: string; reviewed_at: string | null; tenant_id: string | null }
export function DeveloperPanel({ client, language }: { client: Client; language: Language }) {
  const ua = language === 'ua'
  const c = ua
    ? { title: 'Заявки компаній', hint: 'Нова компанія отримує доступ лише після вашого підтвердження. Підтвердження створює компанію, а заявника робить її власником.', loading: 'Завантажуємо заявки…', failed: 'Не вдалося завантажити заявки.', retry: 'Спробувати ще', empty: 'Заявок поки немає.', company: 'Компанія', email: 'Email', date: 'Подано', status: 'Стан', approve: 'Підтвердити', reject: 'Відхилити', busy: 'Зберігаємо…', confirmReject: 'Відхилити заявку компанії', actionFailed: 'Дію не виконано: ', PENDING: 'Чекає', APPROVED: 'Підтверджено', REJECTED: 'Відхилено', pending: 'чекають рішення' }
    : { title: 'Žádosti firem', hint: 'Nová firma získá přístup až po vašem schválení. Schválení vytvoří firmu a žadatele nastaví jako vlastníka.', loading: 'Načítáme žádosti…', failed: 'Žádosti se nepodařilo načíst.', retry: 'Zkusit znovu', empty: 'Zatím žádné žádosti.', company: 'Firma', email: 'E-mail', date: 'Podáno', status: 'Stav', approve: 'Schválit', reject: 'Zamítnout', busy: 'Ukládáme…', confirmReject: 'Zamítnout žádost firmy', actionFailed: 'Akce se nezdařila: ', PENDING: 'Čeká', APPROVED: 'Schváleno', REJECTED: 'Zamítnuto', pending: 'čeká na rozhodnutí' }
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [rows, setRows] = useState<Request[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    try {
      const { data, error } = await rpc(client).rpc('list_company_activation_requests')
      if (error || !Array.isArray(data)) { setState('error'); return }
      setRows(data as Request[]); setState('ready')
    } catch { setState('error') }
  }, [client])
  useEffect(() => {
    let live = true
    Promise.resolve(rpc(client).rpc('list_company_activation_requests')).then(({ data, error }) => {
      if (!live) return
      if (error || !Array.isArray(data)) setState('error'); else { setRows(data as Request[]); setState('ready') }
    }).catch(() => { if (live) setState('error') })
    return () => { live = false }
  }, [client])
  async function review(row: Request, approve: boolean) {
    if (busy) return
    if (!approve && !window.confirm(`${c.confirmReject} «${row.company_name}»?`)) return
    setBusy(row.id); setNotice('')
    try {
      const { error } = await rpc(client).rpc('review_company_activation_request', { p_request_id: row.id, p_approve: approve })
      if (error) setNotice(c.actionFailed + (error.message ?? ''))
      await load()
    } catch { setNotice(c.actionFailed) } finally { setBusy(null) }
  }
  const date = (iso: string) => new Intl.DateTimeFormat(ua ? 'uk-UA' : 'cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  const pending = rows.filter(r => r.status === 'PENDING').length
  return <section className="dev-panel" aria-labelledby="dev-requests">
    <h2 id="dev-requests">{c.title}{state === 'ready' && pending ? <span className="dev-count">{pending} {c.pending}</span> : null}</h2>
    <p className="dev-hint">{c.hint}</p>
    {notice && <p className="dev-error" role="alert">{notice}</p>}
    {state === 'loading' && <p role="status">{c.loading}</p>}
    {state === 'error' && <p role="alert">{c.failed} <button type="button" className="dev-btn" onClick={() => { setState('loading'); void load() }}>{c.retry}</button></p>}
    {state === 'ready' && rows.length === 0 && <p>{c.empty}</p>}
    {state === 'ready' && rows.length > 0 && <ul className="dev-requests">{rows.map(row => <li key={row.id} className={row.status.toLowerCase()}>
      <span className="dev-req-main"><strong>{row.company_name}</strong><small>{row.requester_email} · {c.date} {date(row.created_at)}</small></span>
      {row.status === 'PENDING'
        ? <span className="dev-req-actions"><button type="button" className="dev-btn primary" disabled={busy !== null} onClick={() => void review(row, true)}>{busy === row.id ? c.busy : c.approve}</button><button type="button" className="dev-btn" disabled={busy !== null} onClick={() => void review(row, false)}>{c.reject}</button></span>
        : <span className={'dev-status ' + row.status.toLowerCase()}>{c[row.status]}{row.reviewed_at ? ' · ' + date(row.reviewed_at) : ''}</span>}
    </li>)}</ul>}
  </section>
}
