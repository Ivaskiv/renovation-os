/* ADD-APPROVE on the customer's page: extra work (Vícepráce D1…) the company sent — approve or reject with a reason.
   Only after «Schválit» may the work start; the owner and the subcontractor are told at once. */
import { useState } from 'react'
import type { PortalAddendum } from '../../domain/portal'
import type { Call } from './portalApi'

type Lang = 'cz' | 'ua'
const kc = (c: number) => Math.round(c / 100).toLocaleString('cs-CZ') + ' Kč'

export function PortalAddenda({ list, lang, session, call, reload }: { list: PortalAddendum[]; lang: Lang; session: string; call: Call; reload: () => void }) {
  const L = (t: { ua: string; cz: string }) => lang === 'ua' ? t.ua : t.cz
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [rejecting, setRejecting] = useState<string | null>(null), [why, setWhy] = useState('')
  if (!list.length) return null
  async function decide(id: string, approve: boolean) {
    setBusy(true); setNote('')
    const r = await call({ action: 'addendum', session, id, approve, comment: why }).catch(() => ({ status: 'error' }))
    setBusy(false)
    const st = String(r.status ?? 'error')
    if (st === 'approved' || st === 'rejected') { setRejecting(null); setWhy(''); setNote(L(st === 'approved' ? { ua: 'Дякуємо, погоджено.', cz: 'Děkujeme, schváleno.' } : { ua: 'Дякуємо, ваші зауваження передано.', cz: 'Děkujeme, vaše připomínky jsme předali.' })); reload(); return }
    setNote(L(st === 'comment_required' ? { ua: 'Напишіть, чому ні.', cz: 'Napište prosím důvod.' } : st === 'already' ? { ua: 'Уже вирішено.', cz: 'Už je rozhodnuto.' } : { ua: 'Не вдалося. Спробуйте ще раз.', cz: 'Nepodařilo se. Zkuste znovu.' }))
  }
  const waiting = list.filter(a => a.status === 'sent')
  return <section className="pt-card">
    <h2>{L({ ua: 'Додаткові роботи', cz: 'Vícepráce' })}{waiting.length ? ' · ' + L({ ua: `чекають вашого рішення: ${waiting.length}`, cz: `čeká na vaše rozhodnutí: ${waiting.length}` }) : ''}</h2>
    <p className="pt-muted">{L({ ua: 'Роботи поза кошторисом, які виявились потрібними під час ремонту. Виконуємо лише після вашого погодження.', cz: 'Práce mimo rozpočet, které se ukázaly nutné během rekonstrukce. Provedeme je jen po vašem schválení.' })}</p>
    <ul className="pt-req">{list.map(a => <li key={a.id}>
      <span><b>{a.code}</b> · {a.title} · <b>{kc(a.cents)}</b> {L({ ua: 'без ПДВ', cz: 'bez DPH' })}</span>
      {a.status === 'sent' ? <span className="pt-decide-row">
        <button type="button" className="pt-primary" disabled={busy} onClick={() => void decide(a.id, true)}>✅ {L({ ua: 'Погодити', cz: 'Schválit' })}</button>
        <button type="button" className="pt-reject" disabled={busy} onClick={() => { setRejecting(r => r === a.id ? null : a.id); setWhy('') }}>{L({ ua: 'Ні', cz: 'Neschválit' })}</button>
      </span> : <b className={a.status === 'approved' ? 'pt-ok' : 'pt-reject'}>{a.status === 'approved' ? L({ ua: '✅ погоджено', cz: '✅ schváleno' }) : L({ ua: '↩️ не погоджено', cz: '↩️ neschváleno' })}</b>}
      {rejecting === a.id && <span className="pt-extra">
        <input className="pt-input" value={why} onChange={e => setWhy(e.target.value)} maxLength={1000} placeholder={L({ ua: 'Чому ні? Що змінити?', cz: 'Proč ne? Co změnit?' })} />
        <button type="button" className="pt-reject" disabled={busy || !why.trim()} onClick={() => void decide(a.id, false)}>{L({ ua: 'Надіслати', cz: 'Odeslat' })}</button>
      </span>}
    </li>)}</ul>
    {note && <p className="pt-ok" role="status">{note}</p>}
  </section>
}
