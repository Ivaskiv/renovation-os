/* SHIFT-02: who is on shift right now; the owner can end a worker's shift (now or at a time today). */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'

type Client = ReturnType<typeof createClient>
type Open = { member: string; name: string; project: string; started: string; plan_end: string | null }
const hm = (iso: string) => new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }).format(new Date(iso))

export function OnShiftNow({ client, language, onChanged }: { client: Client; language: 'ua' | 'cz'; onChanged?: () => void }) {
  const ua = language === 'ua'
  const [list, setList] = useState<Open[]>([]), [times, setTimes] = useState<Record<string, string>>({}), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const rpc = client.rpc.bind(client) as unknown as (fn: string, args?: object) => Promise<{ data: unknown; error: unknown }>
  const load = useCallback(async () => {
    const { data, error } = await rpc('owner_open_shifts')
    if (!error && Array.isArray(data)) setList(data as Open[])
  }, [client]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); const t = window.setInterval(() => void load(), 60000); return () => window.clearInterval(t) }, [load])
  async function end(o: Open, at: string) {
    setBusy(true); setMsg('')
    const { data, error } = await rpc('owner_end_shift', { p_member: o.member, p_end: at || 'now' })
    const r = (data ?? {}) as { status?: string; hours?: number }
    const h = String(r.hours ?? 0).replace('.', ',')
    setMsg(error ? (ua ? 'Не вдалося завершити зміну.' : 'Směnu se nepodařilo ukončit.')
      : r.status === 'ended' ? (ua ? `Зміну ${o.name} завершено: ${h} год.` : `Směna ${o.name} ukončena: ${h} h.`)
      : r.status === 'bad_time' ? (ua ? 'Цей час не підходить: раніше за початок або ще не настав.' : 'Tento čas nesedí: je před začátkem nebo ještě nenastal.')
      : (ua ? 'Зміна вже завершена.' : 'Směna už je ukončená.'))
    setBusy(false); void load(); onChanged?.()
  }
  if (!list.length && !msg) return null
  return <section className="crew-panel on-shift" aria-label={ua ? 'Зараз на зміні' : 'Právě na směně'}>
    <h2>{ua ? 'Зараз на зміні' : 'Právě na směně'} · {list.length}</h2>
    <ul className="cs-signals">{list.map(o => <li key={o.member}>
      <b>{o.name}</b> · {o.project} · {ua ? 'з' : 'od'} {hm(o.started)}{o.plan_end ? (ua ? ' · план до ' : ' · plán do ') + hm(o.plan_end) : ''}
      <span className="on-shift-acts">
        <input type="time" aria-label={(ua ? 'Час завершення для ' : 'Čas ukončení pro ') + o.name} value={times[o.member] ?? ''} onChange={e => setTimes(t => ({ ...t, [o.member]: e.target.value }))} />
        <button type="button" className="cs-profile" disabled={busy} onClick={() => void end(o, times[o.member] ?? '')}>{ua ? '⏹ Завершити за нього' : '⏹ Ukončit za něj'}</button>
      </span></li>)}</ul>
    {msg && <p className="cs-msg" role="status">{msg}</p>}
  </section>
}
