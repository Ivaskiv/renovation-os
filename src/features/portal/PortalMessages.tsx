/* MSG-01 (portal, customer): the conversation with the company in the customer's own language. The owner writes in
   Ukrainian; a Czech customer sees the checked Czech translation. The customer's reply goes to the owner's Telegram. */
import { useState } from 'react'
import type { PortalMessage } from '../../domain/portal'
import type { Call } from './portalApi'

type Lang = 'cz' | 'ua'
const when = (iso: string, lang: Lang) => new Date(iso).toLocaleString(lang === 'ua' ? 'uk-UA' : 'cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' })

export function PortalMessages({ list, company, lang, session, call, reload }: { list: PortalMessage[]; company: string; lang: Lang; session: string; call: Call; reload: () => void }) {
  const L = (cz: string, ua: string) => lang === 'ua' ? ua : cz
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  async function send() {
    setBusy(true); setMsg('')
    const r = await call({ action: 'message', session, body: text }).catch(() => ({ status: 'error' }) as Record<string, unknown>)
    setBusy(false)
    if (r.status === 'ok') { setText(''); setMsg(L('Odesláno. Odpovíme co nejdříve.', 'Надіслано. Відповімо якнайшвидше.')); reload(); return }
    setMsg(r.status === 'too_many' ? L('Příliš mnoho zpráv za hodinu. Zkuste to později.', 'Забагато повідомлень за годину. Спробуйте пізніше.')
      : r.status === 'preview' ? L('V náhledu nelze odesílat.', 'У перегляді надсилати не можна.') : L('Nepodařilo se odeslat. Zkuste to znovu.', 'Не вдалося надіслати. Спробуйте ще раз.'))
  }
  return <section className="pt-card"><h2>{L('Zprávy', 'Повідомлення')}</h2>
    {list.length ? <ul className="pt-hw">{list.map((m, i) => <li key={i}><span><b>{m.dir === 'out' ? company : L('Vy', 'Ви')}</b><br />{m.text}</span><small className="pt-muted">{when(m.at, lang)}</small></li>)}</ul>
      : <p className="pt-muted">{L('Zatím žádné zprávy. Napište nám, pokud máte dotaz.', 'Повідомлень ще немає. Напишіть нам, якщо маєте запитання.')}</p>}
    <div className="pt-reject"><textarea maxLength={2000} rows={3} value={text} aria-label={L('Vaše zpráva', 'Ваше повідомлення')} placeholder={L('Vaše zpráva…', 'Ваше повідомлення…')} onChange={e => setText(e.target.value)} />
      <div className="pt-actions"><button type="button" className="pt-primary" disabled={busy || !text.trim()} onClick={() => void send()}>{L('Odeslat', 'Надіслати')}</button></div></div>
    {msg && <p className="pt-ok" role="status">{msg}</p>}
  </section>
}
