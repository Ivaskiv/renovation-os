/* «Чеки» in the reports: receipts sent by the crew or the owner (Telegram or web). New ones wait for the owner:
   check the amount AI read, fix it if needed, confirm — then it counts as the object's own costs in the report. */
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { ProjectFile } from '../../domain/projectFiles'
import { crowns } from '../../domain/portfolio'
import { czDate } from '../objectScreen/invoicePdf'
import { deleteFile, fileUrls } from '../files/filesApi'

type Client = ReturnType<typeof createClient>
export type Receipt = ProjectFile & { projectName: string; memberName: string | null }
type Props = { client: Client; language: 'ua' | 'cz'; receipts: Receipt[]; month: string | null; onChanged: () => void }
const toCents = (v: string) => { const n = Number(v.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null }

export function ReceiptsPanel({ client, language, receipts, month, onChanged }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const waiting = receipts.filter(r => !r.confirmed)
  const done = receipts.filter(r => r.confirmed && (!month || (r.receipt_date ?? r.created_at).slice(0, 7) === month))
  const [edit, setEdit] = useState<Record<string, { amount: string; vendor: string; date: string }>>({})
  const [urls, setUrls] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const key = waiting.map(r => r.path).join('|')

  useEffect(() => {
    let live = true
    if (waiting.length) fileUrls(client, waiting.map(r => r.path)).then(u => { if (live) setUrls(u) }).catch(() => {})
    return () => { live = false }
  }, [client, key]) // eslint-disable-line react-hooks/exhaustive-deps

  const val = (r: Receipt) => edit[r.id] ?? { amount: r.amount_cents === null ? '' : String(r.amount_cents / 100), vendor: r.vendor ?? '', date: r.receipt_date ?? r.created_at.slice(0, 10) }
  async function confirm(r: Receipt) {
    const v = val(r), cents = toCents(v.amount)
    if (cents === null || !v.amount.trim()) { setErr(L('Вкажіть суму чека.', 'Zadejte částku účtenky.')); return }
    setBusy(true); setErr('')
    const { error } = await client.from('project_files').update({ amount_cents: cents, vendor: v.vendor.trim() || null, receipt_date: v.date || null, confirmed: true } as never).eq('id', r.id)
    setBusy(false)
    if (error) { setErr(L('Не вдалося зберегти.', 'Uložení se nepodařilo.')); return }
    onChanged()
  }
  async function unconfirm(r: Receipt) {
    setBusy(true); const { error } = await client.from('project_files').update({ confirmed: false } as never).eq('id', r.id); setBusy(false)
    if (!error) onChanged()
  }
  async function remove(r: Receipt) {
    setBusy(true); setErr('')
    try { await deleteFile(client, r); onChanged() } catch { setErr(L('Не вдалося видалити.', 'Smazání se nepodařilo.')) } finally { setBusy(false) }
  }
  const set = (r: Receipt, k: 'amount' | 'vendor' | 'date', v: string) => setEdit(e => ({ ...e, [r.id]: { ...val(r), [k]: v } }))

  return <section className="home-panel inv-panel rec-panel">
    <div className="home-panel-head"><h2>{L('Чеки', 'Účtenky')}</h2><small className="rec-hint">{L('Надсилайте фото чека в Telegram-бот — бригада теж може.', 'Pošlete fotku účtenky do Telegram bota — může i parta.')}</small></div>
    {err && <p className="bill-msg err">{err}</p>}
    {waiting.length > 0 && <><h3 className="ho-sub">{L('Нові — перевірте суму й підтвердіть', 'Nové — zkontrolujte a potvrďte')} <small>{waiting.length}</small></h3>
      <ul className="inv-list">{waiting.map(r => { const v = val(r)
        return <li key={r.id} className="rec-row">
          <a className="ph-thumb" href={urls[r.path]} target="_blank" rel="noreferrer" aria-label={L('Відкрити чек', 'Otevřít účtenku')}>{r.path.endsWith('.pdf') ? <span>PDF</span> : urls[r.path] ? <img src={urls[r.path]} alt="" /> : <span>…</span>}</a>
          <div className="inv-what"><strong>{r.projectName}</strong><small>{r.memberName ? r.memberName + ' · ' : ''}{r.source === 'telegram' ? 'Telegram' : L('сайт', 'web')} · {czDate(r.created_at.slice(0, 10))}{r.amount_cents === null ? L(' · AI не прочитав суму', ' · AI částku nepřečetl') : ''}</small></div>
          <div className="rec-fields">
            <input inputMode="decimal" aria-label={L('Сума, Kč', 'Částka, Kč')} placeholder="Kč" value={v.amount} onChange={e => set(r, 'amount', e.target.value)} />
            <input aria-label={L('Магазин', 'Obchod')} placeholder={L('Магазин', 'Obchod')} maxLength={160} value={v.vendor} onChange={e => set(r, 'vendor', e.target.value)} />
            <input type="date" aria-label={L('Дата', 'Datum')} value={v.date} onChange={e => set(r, 'date', e.target.value)} />
          </div>
          <div className="inv-acts"><button type="button" className="home-btn primary" disabled={busy} onClick={() => void confirm(r)}>{L('Підтвердити', 'Potvrdit')}</button><button type="button" className="home-link" disabled={busy} onClick={() => void remove(r)}>{L('Видалити', 'Smazat')}</button></div>
        </li> })}</ul></>}
    {done.length > 0 && <><h3 className="ho-sub">{month ? L('Підтверджені за місяць', 'Potvrzené za měsíc') : L('Підтверджені', 'Potvrzené')} <small>{crowns(done.reduce((s, r) => s + (r.amount_cents ?? 0), 0))}</small></h3>
      <ul className="rec-done">{done.map(r => <li key={r.id}><span>{r.projectName}{r.vendor ? ' · ' + r.vendor : ''}<small>{czDate(r.receipt_date)}{r.memberName ? ' · ' + r.memberName : ''}</small></span><b>{crowns(r.amount_cents ?? 0)}</b>
        <button type="button" className="home-link" disabled={busy} onClick={() => void unconfirm(r)}>{L('змінити', 'změnit')}</button></li>)}</ul></>}
    {!waiting.length && !done.length && <p className="bill-empty">{L('Чеків ще немає. Сфотографуйте чек і надішліть у Telegram-бот: він запитає об’єкт, а AI прочитає суму. Після підтвердження чек піде у витрати об’єкта.', 'Zatím žádné účtenky. Vyfoťte účtenku a pošlete do Telegram bota: zeptá se na stavbu a AI přečte částku. Po potvrzení se započte do nákladů stavby.')}</p>}
  </section>
}
