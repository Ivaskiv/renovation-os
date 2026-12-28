/* Portal (customer): předávací protokoly the owner sent. The customer reads what is handed over and confirms
   with their name; a remark becomes a defect of the protocol («převzato s výhradami»). */
import { useState } from 'react'
import type { PortalHandover } from '../../domain/portal'
import type { Call } from './portalApi'

type Lang = 'cz' | 'ua'
const day = (iso: string | null) => iso ? Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '. ' + iso.slice(0, 4) : ''

export function PortalHandovers({ list, lang, session, call, reload }: { list: PortalHandover[]; lang: Lang; session: string; call: Call; reload: () => void }) {
  const L = (cz: string, ua: string) => lang === 'ua' ? ua : cz
  const [name, setName] = useState(''), [comment, setComment] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  if (!list.length) return null

  async function sign(h: PortalHandover) {
    setBusy(true); setMsg('')
    const r = await call({ action: 'sign_handover', session, handover: h.id, name, comment }).catch(() => ({ status: 'error' }) as Record<string, unknown>)
    setBusy(false)
    if (r.status === 'ok') { setComment(''); setMsg(L('Děkujeme, převzetí je potvrzeno.', 'Дякуємо, приймання підтверджено.')); reload(); return }
    setMsg(r.status === 'name_required' ? L('Napište prosím své jméno.', 'Напишіть, будь ласка, своє ім’я.') : r.status === 'already_signed' ? L('Protokol už je podepsán.', 'Протокол уже підписано.') : L('Nepodařilo se odeslat. Zkuste to znovu.', 'Не вдалося надіслати. Спробуйте ще раз.'))
  }

  return <section className="pt-card"><h2>{L('Předání díla', 'Приймання робіт')}</h2>
    {msg && <p className="pt-ok" role="status">{msg}</p>}
    {list.map(h => { const open = h.defects.filter(d => !d.fixed_on)
      return <div key={h.id} className="pt-handover">
        <div className="pt-row"><h3>{h.kind === 'final' ? L('Předávací protokol', 'Протокол здачі') : L('Dílčí protokol', 'Частковий протокол')} č. {h.number}</h3><span className="pt-muted">{day(h.handed_on)}</span></div>
        {h.works.length > 0 && <ul className="pt-hw">{h.works.map((w, i) => <li key={i}><span>{w.name}</span><b>{[w.qty, w.unit].filter(Boolean).join(' ')}</b></li>)}</ul>}
        {h.defects.length > 0 && <><p className="pt-muted">{L('Vady a nedodělky', 'Недоробки')}{open.length ? ` · ${L('zbývá', 'лишилось')} ${open.length}` : ` · ${L('vše odstraněno', 'усе виправлено')}`}</p>
          <ul className="pt-hd">{h.defects.map((d, i) => <li key={i} className={d.fixed_on ? 'fixed' : ''}><span>{d.text}</span><small>{d.fixed_on ? L('odstraněno ', 'виправлено ') + day(d.fixed_on) : d.due_on ? L('do ', 'до ') + day(d.due_on) : ''}</small></li>)}</ul></>}
        {h.status === 'signed' ? <p className="pt-ok">{L('Převzato', 'Прийнято')}: {h.signed_by}, {day(h.signed_on)}</p>
          : <div className="pt-decide"><p>{L('Souhlasíte s převzetím?', 'Підтверджуєте приймання?')}</p>
            <input className="pt-input" maxLength={160} placeholder={L('Vaše jméno a příjmení', 'Ваше ім’я та прізвище')} aria-label={L('Jméno', 'Ім’я')} value={name} onChange={e => setName(e.target.value)} />
            <textarea rows={2} maxLength={300} placeholder={L('Připomínky (nepovinné) — zapíšeme je jako vadu k odstranění', 'Зауваження (необов’язково) — запишемо як недоробку')} aria-label={L('Připomínky', 'Зауваження')} value={comment} onChange={e => setComment(e.target.value)} />
            <div className="pt-actions"><button type="button" className="pt-primary" disabled={busy || name.trim().length < 2} onClick={() => void sign(h)}>{comment.trim() ? L('Převzít s výhradami', 'Прийняти із зауваженнями') : L('Potvrzuji převzetí', 'Підтверджую приймання')}</button></div></div>}
      </div> })}
  </section>
}
