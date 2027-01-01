/* PAY-01: «Оплатити» — one dialog for an advance, a bonus or a subcontractor's invoice. The app never sends money:
   bank → QR Platba to scan in the owner's bank app, then «Я оплатив»; cash → numbered výdajový pokladní doklad and the
   worker confirms in the bot. owner_pay() records it, marks the invoice paid and tells the worker his state. */
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import QRCode from 'qrcode'
import { METHOD_NOTE, czIban, spd, vsFrom } from '../../domain/payments'
import './finance.css'

type Client = ReturnType<typeof createClient>
export type PayTarget = { payoutId: string; memberId: string; memberName: string; bankAccount: string | null; amountCents: number; what: string; invoiceNumber?: string | null }
type Props = { client: Client; language: 'ua' | 'cz'; target: PayTarget; onClose: (paid: boolean) => void }

const kc = (c: number) => (c / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 2 }) + ' Kč'
const czDay = () => new Date().toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' })

export function PayDialog({ client, language, target, onClose }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [method, setMethod] = useState<'bank' | 'cash'>('bank'), [account, setAccount] = useState(target.bankAccount ?? ''), [qr, setQr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [done, setDone] = useState<{ doc: string | null; notified: boolean } | null>(null)
  const iban = czIban(account)
  useEffect(() => {
    let live = true
    if (method !== 'bank' || !iban) { setQr(null); return }
    const text = spd({ iban, amountCents: target.amountCents, name: target.memberName, message: target.what, vs: vsFrom(target.invoiceNumber) })
    QRCode.toDataURL(text, { margin: 1, width: 240, errorCorrectionLevel: 'M' }).then(u => { if (live) setQr(u) }).catch(() => { if (live) setQr(null) })
    return () => { live = false }
  }, [method, iban, target.amountCents, target.memberName, target.what, target.invoiceNumber])

  async function pay() {
    setBusy(true); setError(null)
    try {
      if (method === 'bank' && account.trim() !== (target.bankAccount ?? '')) {
        const u = await (client.from('crew_members') as unknown as { update: (v: Record<string, unknown>) => { eq: (k: string, v: string) => PromiseLike<{ error: unknown }> } }).update({ bank_account: account.trim() }).eq('id', target.memberId)
        if (u.error) throw u.error
      }
      const rpc = client.rpc.bind(client) as unknown as (f: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>
      const r = await rpc('owner_pay', { p_payout: target.payoutId, p_method: method })
      if (r.error) throw r.error
      const d = (r.data ?? {}) as { cash_doc?: string | null; notified?: boolean }
      setDone({ doc: d.cash_doc ?? null, notified: !!d.notified })
    } catch (e) {
      const m = String((e as { message?: string })?.message ?? '')
      setError(m.includes('cash_limit') ? L('Понад 270 000 Kč готівкою одній людині за день не можна — платіть переказом.', 'Nad 270 000 Kč v hotovosti jedné osobě za den nelze — plaťte převodem.')
        : m.includes('payroll_month_locked') ? L('Зарплати за цей місяць уже закриті.', 'Mzdy za tento měsíc jsou uzavřené.') : L('Не вдалося записати оплату.', 'Platbu se nepodařilo zapsat.'))
    } finally { setBusy(false) }
  }
  function printCash(doc: string) {
    const w = window.open('', '_blank'); if (!w) return
    const pre = w.document.createElement('pre'); pre.style.cssText = 'font:15px/1.6 system-ui;max-width:640px;margin:32px auto;white-space:pre-wrap'
    pre.textContent = [`VÝDAJOVÝ POKLADNÍ DOKLAD č. ${doc}`, '', `Datum: ${czDay()}`, `Vyplaceno: ${target.memberName}`, `Částka: ${kc(target.amountCents)}`, `Účel: ${target.what}`, '',
      'Vydal: ____________________        Přijal: ____________________'].join('\n')
    w.document.title = doc; w.document.body.append(pre)
  }

  return <div className="overlay pay-overlay" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(!!done) }}>
    <div className="dialog pay-dialog" role="dialog" aria-modal="true" aria-labelledby="pay-h">
      <h3 id="pay-h">{L('Оплатити', 'Zaplatit')}: {kc(target.amountCents)}</h3>
      <p className="msg">{target.memberName} · {target.what}</p>
      {!done && <>
        <div className="pay-methods" role="radiogroup" aria-label={L('Як платите', 'Jak platíte')}>
          <button type="button" role="radio" aria-checked={method === 'bank'} className={'btn' + (method === 'bank' ? ' primary' : '')} onClick={() => setMethod('bank')}>🏦 {L('Переказ (QR)', 'Převod (QR)')}</button>
          <button type="button" role="radio" aria-checked={method === 'cash'} className={'btn' + (method === 'cash' ? ' primary' : '')} onClick={() => setMethod('cash')}>💵 {L('Готівка', 'Hotovost')}</button>
        </div>
        <p className="msg">{METHOD_NOTE[method][ua ? 0 : 1]}</p>
        {method === 'bank' && <>
          <label className="field"><span>{L('Рахунок отримувача', 'Účet příjemce')}</span><input value={account} placeholder="123456789/0800" onChange={e => setAccount(e.target.value)} aria-invalid={!!account && !iban} /></label>
          {account && !iban && <p className="msg bad">{L('Перевірте номер рахунку: формат 123456789/0800 або IBAN CZ…', 'Zkontrolujte číslo účtu: 123456789/0800 nebo IBAN CZ…')}</p>}
          {qr && <figure className="pay-qr"><img src={qr} alt={L('QR Platba', 'QR Platba')} width={240} height={240} /><figcaption>{L('Відскануйте в застосунку банку. Перевірте там суму й отримувача і підтвердіть платіж у банку. Потім натисніть «Я оплатив».', 'Naskenujte v aplikaci banky, zkontrolujte částku a příjemce, potvrďte platbu v bance. Pak klikněte «Zaplatil jsem».')}</figcaption></figure>}
        </>}
        {error && <p className="msg bad" role="alert">{error}</p>}
        <div className="btns">
          <button className="btn primary" type="button" disabled={busy || (method === 'bank' && !iban)} onClick={() => void pay()}>{method === 'bank' ? L('Я оплатив у банку', 'Zaplatil jsem v bance') : L('Видав готівку', 'Vyplatil jsem hotově')}</button>
          <button className="btn" type="button" disabled={busy} onClick={() => onClose(false)}>{L('Скасувати', 'Zrušit')}</button>
        </div>
      </>}
      {done && <>
        <p className="msg">✅ {L('Записано.', 'Zapsáno.')} {done.notified ? L('Працівник уже бачить це в боті — скільки отримав і скільки лишилось.', 'Pracovník to už vidí v botu.') : L('Працівник ще не в боті — передайте йому суму особисто.', 'Pracovník ještě není v botu.')}</p>
        {done.doc && <p className="msg">{L('Касовий документ', 'Pokladní doklad')} <b>{done.doc}</b> — {L('роздрукуйте й дайте підписати; у боті він натисне «Отримав».', 'vytiskněte a nechte podepsat; v botu potvrdí převzetí.')}</p>}
        <div className="btns">{done.doc && <button className="btn" type="button" onClick={() => printCash(done.doc!)}>{L('Друк документа', 'Tisk dokladu')}</button>}<button className="btn primary" type="button" onClick={() => onClose(true)}>{L('Готово', 'Hotovo')}</button></div>
      </>}
    </div>
  </div>
}
