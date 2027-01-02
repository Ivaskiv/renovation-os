/* SUB-INVOICE-PDF on the subcontractor's page: «Мої фактури». A draft shows the PDF (always Czech — a legal document),
   asks once for IČO / address / account if missing, and is signed with one button (simple electronic signature). */
import { useState } from 'react'
import { missingForSign, scInvoiceHtml } from '../../domain/scInvoice'
import type { WorkerView } from '../../domain/portal'
import type { Call } from './portalApi'

type Lang = 'cz' | 'ua'
const kc = (c: number) => Math.round(c / 100).toLocaleString('cs-CZ') + ' Kč'

export function SubInvoices({ v, lang, session, call, reload }: { v: WorkerView; lang: Lang; session: string; call: Call; reload: () => void }) {
  const L = (t: { ua: string; cz: string }) => lang === 'ua' ? t.ua : t.cz
  const list = v.invoices ?? [], [open, setOpen] = useState<string | null>(list.find(i => i.status === 'draft')?.id ?? null)
  const [ico, setIco] = useState(v.profile?.ico ?? ''), [address, setAddress] = useState(v.profile?.address ?? ''), [bank, setBank] = useState(v.profile?.bank ?? '')
  const [busy, setBusy] = useState(false), [note, setNote] = useState('')
  if (!list.length) return null
  const ST: Record<string, { ua: string; cz: string }> = { draft: { ua: '✍️ чекає вашого підпису', cz: '✍️ čeká na váš podpis' }, received: { ua: '📨 у власника', cz: '📨 u majitele' },
    approved: { ua: '✅ до оплати', cz: '✅ k úhradě' }, paid: { ua: '💸 оплачено', cz: '💸 zaplaceno' }, rejected: { ua: '↩️ відхилено', cz: '↩️ zamítnuto' } }
  async function sign(id: string) {
    setBusy(true); setNote('')
    const r = await call({ action: 'sc_sign', session, id, ico: ico.replace(/\s/g, ''), address, bank }).catch(() => ({ status: 'error' }))
    setBusy(false)
    const st = String(r.status ?? 'error')
    if (st === 'ok') { setNote(L({ ua: '✍️ Підписано й надіслано власнику.', cz: '✍️ Podepsáno a odesláno majiteli.' })); reload(); return }
    setNote(L(st === 'bad_ico' ? { ua: 'IČO — це 8 цифр.', cz: 'IČO má 8 číslic.' } : st === 'need_profile' ? { ua: 'Заповніть IČO, адресу й рахунок.', cz: 'Doplňte IČO, adresu a účet.' }
      : st === 'already' ? { ua: 'Цю фактуру вже підписано.', cz: 'Faktura už je podepsaná.' } : { ua: 'Не вдалося. Спробуйте ще раз.', cz: 'Nepodařilo se. Zkuste znovu.' }))
  }
  return <section className="pt-card" id="pt-inv">
    <h2>{L({ ua: 'Мої фактури', cz: 'Moje faktury' })}</h2>
    <ul className="pt-req">{list.map(i => <li key={i.id}><button type="button" className="pt-link" onClick={() => setOpen(o => o === i.id ? null : i.id)}>№ {i.number} · {kc(i.amount_cents)}</button><b className={i.status === 'paid' || i.status === 'approved' ? 'pt-ok' : i.status === 'rejected' ? 'pt-reject' : 'pt-wait'}>{L(ST[i.status] ?? { ua: i.status, cz: i.status })}</b></li>)}</ul>
    {list.filter(i => i.id === open).map(i => { const draft = i.status === 'draft', miss = draft ? missingForSign({ ...i.doc, supplier: { ...i.doc.supplier, ico: ico || null, address: address || null, bank: bank || null } }) : []
      return <div key={i.id} className="pt-extra">
        <iframe className="pt-doc" title={'Faktura ' + i.number} srcDoc={scInvoiceHtml({ ...i.doc, supplier: draft ? { ...i.doc.supplier, ico: ico || null, address: address || null, bank: bank || null } : i.doc.supplier }, { at: i.signed_at, by: null, hash: i.hash })} />
        {draft && <>
          {(!v.profile?.ico || !v.profile?.address || !v.profile?.bank) && <>
            <p className="pt-muted">{L({ ua: 'Ваші дані для фактури (один раз):', cz: 'Vaše údaje na fakturu (jednou):' })}</p>
            <input className="pt-input" value={ico} onChange={e => setIco(e.target.value.replace(/[^\d]/g, '').slice(0, 8))} inputMode="numeric" placeholder="IČO (8 číslic)" />
            <input className="pt-input" value={address} onChange={e => setAddress(e.target.value)} maxLength={200} placeholder={L({ ua: 'Адреса (вулиця, PSČ, місто)', cz: 'Adresa (ulice, PSČ, město)' })} />
            <input className="pt-input" value={bank} onChange={e => setBank(e.target.value)} maxLength={60} placeholder={L({ ua: 'Банківський рахунок (123456789/0100)', cz: 'Bankovní účet (123456789/0100)' })} />
          </>}
          <button type="button" className="pt-primary" disabled={busy || miss.length > 0} onClick={() => void sign(i.id)}>✍️ {L({ ua: 'Підписую фактуру', cz: 'Podepisuji fakturu' })}</button>
          <p className="pt-muted">{L({ ua: 'Підпис: ваше ім’я, час і відбиток (SHA-256) саме цього документа. Після підпису змінити фактуру не можна.', cz: 'Podpis: vaše jméno, čas a otisk (SHA-256) přesně tohoto dokumentu. Po podpisu fakturu nelze změnit.' })}</p>
        </>}
        {note && <p className="pt-muted" role="status">{note}</p>}
      </div> })}
  </section>
}
