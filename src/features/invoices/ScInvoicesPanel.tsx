/* SUB-INVOICE-PDF for the owner: «Від підрядників» — signed invoices of subcontractors with the PDF they signed,
   «✅ До оплати» and «💸 Оплачено». The app never moves money: «Оплачено» is marked after the owner's own transfer. */
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { scInvoiceHtml, type ScInvoiceDoc } from '../../domain/scInvoice'
import { printHandover } from '../handover/handoverPdf'

type Client = ReturnType<typeof createClient>
type Row = { id: string; number: string; amount_cents: number; status: string; issued: string; due: string | null; signed_at: string | null; signed_by: string | null; hash: string | null; who: string; project: string; project_id: string; doc: ScInvoiceDoc }
const kc = (c: number) => Math.round(c / 100).toLocaleString('cs-CZ') + ' Kč'

export function ScInvoicesPanel({ client, language, onOpenProject }: { client: Client; language: 'ua' | 'cz'; onOpenProject: (id: string) => void }) {
  const ua = language === 'ua', L = (u: string, c: string) => ua ? u : c
  const [rows, setRows] = useState<Row[] | null>(null), [busy, setBusy] = useState(false), [note, setNote] = useState('')
  const load = async () => { const r = await client.rpc('owner_sc_invoices'); setRows(r.error ? [] : (r.data as Row[])) }
  useEffect(() => { void load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  async function set(r: Row, status: 'approved' | 'paid' | 'rejected') {
    setBusy(true); setNote('')
    const patch: Record<string, unknown> = { status }; if (status === 'paid') patch.paid_at = new Date().toISOString()
    const res = await client.from('subcontract_invoices').update(patch as never).eq('id', r.id)
    setBusy(false); setNote(res.error ? L('Не вдалося зберегти.', 'Nepodařilo se uložit.') : status === 'paid' ? L('Позначено оплаченою.', 'Označeno jako zaplacené.') : status === 'approved' ? L('Погоджено до оплати.', 'Schváleno k úhradě.') : L('Відхилено.', 'Zamítnuto.'))
    void load()
  }
  const ST: Record<string, string> = { received: L('📨 нова — перевірте', '📨 nová — zkontrolujte'), approved: L('✅ до оплати', '✅ k úhradě'), paid: L('💸 оплачено', '💸 zaplaceno'), rejected: L('↩️ відхилено', '↩️ zamítnuto') }
  if (!rows) return <p className="empty-msg">{L('Завантажую…', 'Načítám…')}</p>
  if (!rows.length) return <p className="empty-msg">{L('Фактур від підрядників ще немає. Вони з’являються тут, коли підрядник підпише фактуру за прийнятий етап.', 'Faktury od subdodavatelů zatím nejsou. Objeví se, když subdodavatel podepíše fakturu za převzatou etapu.')}</p>
  return <>
    <ul className="inv-list">{rows.map(r => <li key={r.id} className={'inv-row ' + (r.status === 'paid' ? 'paid' : r.status === 'received' ? 'open' : '')}>
      <div><strong>№ {r.number} · {kc(r.amount_cents)}</strong><small>{r.who} · <button type="button" className="link-btn" onClick={() => onOpenProject(r.project_id)}>{r.project}</button></small>
        <small>{ST[r.status] ?? r.status}{r.signed_at ? ' · ✍️ ' + L('підписано', 'podepsáno') + ' ' + new Date(r.signed_at).toLocaleDateString('cs-CZ') : ''}{r.due ? ' · ' + L('сплатити до', 'splatnost') + ' ' + new Date(r.due).toLocaleDateString('cs-CZ') : ''}</small></div>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => printHandover(scInvoiceHtml(r.doc, { at: r.signed_at, by: r.signed_by, hash: r.hash }))}>📄 PDF</button>
        {r.status === 'received' && <><button type="button" className="btn primary" disabled={busy} onClick={() => void set(r, 'approved')}>✅ {L('До оплати', 'K úhradě')}</button><button type="button" className="btn" disabled={busy} onClick={() => void set(r, 'rejected')}>↩️ {L('Відхилити', 'Zamítnout')}</button></>}
        {r.status === 'approved' && <button type="button" className="btn primary" disabled={busy} onClick={() => void set(r, 'paid')}>💸 {L('Я оплатив — позначити', 'Zaplatil jsem — označit')}</button>}
      </div></li>)}</ul>
    {note && <p className="msg" role="status">{note}</p>}
  </>
}
