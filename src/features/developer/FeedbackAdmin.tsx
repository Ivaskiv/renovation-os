/* Platform admin: every «Відгук» from owners, customers and workers; mark as done. Server checks is_platform_admin. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { KINDS } from '../../domain/feedback'
import { FEEDBACK_CHANGED } from './useFeedbackCount'
import '../feedback/feedback.css'

type Client = ReturnType<typeof createClient>
type Item = { id: string; company: string | null; source: 'owner' | 'customer' | 'worker'; kind: 'idea' | 'bug' | 'praise'; rating: number | null; body: string; page: string; version: string; status: 'new' | 'done'; created_at: string }
const SOURCE = { owner: ['власник', 'majitel'], customer: ['замовник', 'zákazník'], worker: ['працівник', 'pracovník'] } as const

export function FeedbackAdmin({ client, language }: { client: Client; language: 'ua' | 'cz' }) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [items, setItems] = useState<Item[] | null>(null), [failed, setFailed] = useState(false), [all, setAll] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('list_app_feedback' as never)
    if (error || !Array.isArray(data)) { setFailed(true); return }
    setItems(data as Item[]); setFailed(false)
  }, [client])
  useEffect(() => { let live = true; void (async () => { if (live) await load() })(); return () => { live = false } }, [load])
  async function toggle(i: Item) {
    const { error } = await client.from('app_feedback').update({ status: i.status === 'new' ? 'done' : 'new' } as never).eq('id', i.id)
    if (!error) setItems(list => list && list.map(x => x.id === i.id ? { ...x, status: x.status === 'new' ? 'done' : 'new' } : x))
    if (!error) window.dispatchEvent(new Event(FEEDBACK_CHANGED))
  }
  const shown = (items ?? []).filter(i => all || i.status === 'new')
  return <section className="fb-admin" id="feedback-admin">
    <div className="fb-admin-head"><h2>{L('Відгуки користувачів', 'Zpětná vazba')} <small>{(items ?? []).filter(i => i.status === 'new').length} {L('нових', 'nových')}</small></h2>
      <label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> {L('показати опрацьовані', 'zobrazit vyřízené')}</label></div>
    {failed && <p role="alert">{L('Не вдалося завантажити відгуки.', 'Zpětnou vazbu se nepodařilo načíst.')}</p>}
    {items && shown.length === 0 && <p className="fb-admin-empty">{L('Нових відгуків немає.', 'Žádné nové zprávy.')}</p>}
    <ul className="fb-admin-list">{shown.map(i => { const k = KINDS.find(x => x.id === i.kind)
      return <li key={i.id} className={i.status}>
        <div className="fb-admin-meta"><b>{k?.icon} {ua ? k?.ua : k?.cz}</b>{i.rating ? <span>{'★'.repeat(i.rating)}</span> : null}<span>{i.company ?? '—'} · {SOURCE[i.source][ua ? 0 : 1]}</span><span>{new Date(i.created_at).toLocaleString(ua ? 'uk-UA' : 'cs-CZ', { timeZone: 'Europe/Prague', dateStyle: 'short', timeStyle: 'short' })}</span></div>
        <p>{i.body}</p>
        <div className="fb-admin-foot"><small>{i.page}{i.version ? ' · ' + i.version : ''}</small><button type="button" className="details-button" onClick={() => void toggle(i)}>{i.status === 'new' ? L('Опрацьовано', 'Vyřízeno') : L('Повернути', 'Vrátit')}</button></div>
      </li> })}</ul>
  </section>
}
