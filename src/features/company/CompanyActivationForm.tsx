import { useEffect, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language } from '../estimates'

type ActivationRequest = { company_name: string; status: string }
type ActivationTable = {
  select: (columns: string) => { eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> } }
  insert: (value: { requester_user_id: string; company_name: string }) => PromiseLike<{ error: unknown }>
}
async function readActivationRequest(client: ReturnType<typeof createClient>): Promise<ActivationRequest | null> {
  const { data: auth, error: authError } = await client.auth.getUser()
  if (authError || !auth.user) throw new Error('authentication')
  const table = client.from('company_activation_requests') as unknown as ActivationTable
  const { data, error } = await table.select('company_name,status').eq('requester_user_id', auth.user.id).maybeSingle()
  if (error) throw error
  if (data === null) return null
  if (typeof data !== 'object' || !('company_name' in data) || !('status' in data) || typeof data.company_name !== 'string' || typeof data.status !== 'string') throw new Error('invalid request')
  return { company_name: data.company_name, status: data.status }
}
async function submitActivationRequest(client: ReturnType<typeof createClient>, companyName: string): Promise<ActivationRequest> {
  const name = companyName.trim()
  if (!name) throw new Error('empty name')
  const { data: auth, error: authError } = await client.auth.getUser()
  if (authError || !auth.user) throw new Error('authentication')
  const table = client.from('company_activation_requests') as unknown as ActivationTable
  const { error } = await table.insert({ requester_user_id: auth.user.id, company_name: name })
  if (error) throw error
  const request = await readActivationRequest(client)
  if (!request) throw new Error('confirmation unavailable')
  return request
}

export function CompanyActivationForm({ language, client }: { language: Language; client: ReturnType<typeof createClient> }) {
  const copy = language === 'ua'
    ? { title: 'Активація компанії', name: 'Назва компанії', submit: 'НАДІСЛАТИ ЗАПИТ', loading: 'Перевіряємо заявку…', sent: 'Заявку надіслано', status: 'Статус заявки', error: 'Не вдалося перевірити заявку. Перевірте з’єднання та спробуйте ще раз.', retry: 'ПЕРЕВІРИТИ ЩЕ РАЗ', failed: 'Не вдалося надіслати заявку. Перевірте назву та спробуйте ще раз.' }
    : { title: 'Aktivace společnosti', name: 'Název společnosti', submit: 'ODESLAT ŽÁDOST', loading: 'Kontrolujeme žádost…', sent: 'Žádost byla odeslána', status: 'Stav žádosti', error: 'Žádost se nepodařilo ověřit. Zkontrolujte připojení a zkuste to znovu.', retry: 'ZKONTROLOVAT ZNOVU', failed: 'Žádost se nepodařilo odeslat. Zkontrolujte název a zkuste to znovu.' }
  const [name, setName] = useState('')
  const [request, setRequest] = useState<ActivationRequest | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'pending' | 'readError' | 'submitError'>('loading')
  const alive = useRef(false)
  const locked = useRef(false)
  async function refresh() {
    setState('loading')
    try { const existing = await readActivationRequest(client); if (alive.current) { setRequest(existing); setState('ready') } }
    catch { if (alive.current) setState('readError') }
  }
  useEffect(() => {
    alive.current = true
    void refresh()
    return () => { alive.current = false }
    // Client is fixed for the lifetime of the authenticated form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client])
  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked.current || state !== 'ready' && state !== 'submitError' || !name.trim()) return
    locked.current = true; setState('pending')
    try {
      const saved = await submitActivationRequest(client, name)
      /* SIGNUP-02: the company is active at once — open the app. */
      if (saved.status === 'APPROVED') { window.location.reload(); return }
      if (alive.current) { setRequest(saved); setState('ready') }
    } catch {
      try {
        const existing = await readActivationRequest(client)
        if (alive.current) { setRequest(existing); setState(existing ? 'ready' : 'submitError') }
      } catch { if (alive.current) setState('readError') }
    } finally { locked.current = false }
  }
  return <div><h2>{copy.title}</h2>{state === 'loading' && <p role="status">{copy.loading}</p>}{state === 'readError' && <><p role="alert">{copy.error}</p><button type="button" className="auth-primary" onClick={() => void refresh()}>{copy.retry}</button></>}{request && state !== 'loading' && state !== 'readError' && <div role="status"><p>{copy.sent}</p><p>{request.company_name}</p><p>{copy.status}: {request.status}</p></div>}{!request && (state === 'ready' || state === 'pending' || state === 'submitError') && <form onSubmit={event => void submitRequest(event)}><label>{copy.name}<input name="companyName" type="text" autoComplete="organization" required value={name} onChange={event => setName(event.target.value)} /></label>{state === 'submitError' && <p role="alert">{copy.failed}</p>}<button type="submit" className="auth-primary" disabled={state === 'pending' || !name.trim()}>{state === 'pending' ? copy.loading : copy.submit}</button></form>}</div>
}

