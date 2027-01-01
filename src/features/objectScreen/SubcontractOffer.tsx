/* SUB-OFFER-01 (owner side of one subcontract): send the offer to the bot, see where it stands (interested, visit day,
   negotiating), decide the subcontractor's changes, propose your own, agree the same version. An accepted change that
   alters the work for the customer can be carried into the customer's estimate with one button (price stays yours).
   The subcontractor never sees the customer's prices. All rules: supabase/migrations/20270101210000_sub_offer.sql. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { offerStage, type ScChange, type ScLine } from '../../domain/subOffer'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
export type OfferSc = { id: string; status: string; offer_state: string | null; offer_sent_at: string | null; visit_on: string | null; visit_confirmed: boolean; scope_version: number; sub_ok_version: number | null; owner_ok_version: number | null; price_cents: number }
type Props = { client: Client; sc: OfferSc; who: string; language: 'ua' | 'cz'; showToast: (m: string) => void; reload: () => void
  onToCustomer?: (line: { description: string; quantity: number; unit: string }) => boolean }

const kc = (c: number) => (c / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 0 }) + ' Kč'
const dm = (iso: string | null) => iso ? iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' : '—'
const toC = (v: string) => Math.round(Number(String(v).replace(/\s/g, '').replace(',', '.')) * 100) || 0

export function SubcontractOffer({ client, sc, who, language, showToast, reload, onToCustomer }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [lines, setLines] = useState<ScLine[]>([]), [changes, setChanges] = useState<ScChange[]>([]), [busy, setBusy] = useState(false)
  const [add, setAdd] = useState<null | { description: string; quantity: string; unit: string; rate: string }>(null)
  const db = (t: string) => client.from(t) as unknown as { select: (c: string) => { eq: (k: string, v: string) => PromiseLike<{ data: Row[] | null; error: unknown }> } }
  const rpc = client.rpc.bind(client) as unknown as (f: string, a: Row) => PromiseLike<{ data: unknown; error: unknown }>
  const load = useCallback(async () => {
    const [l, c] = await Promise.all([db('subcontract_lines').select('*').eq('subcontract_id', sc.id), db('subcontract_changes').select('*').eq('subcontract_id', sc.id)])
    setLines(((l.data ?? []) as unknown as ScLine[]).filter(x => !x.removed).sort((a, b) => a.position - b.position))
    setChanges(((c.data ?? []) as unknown as ScChange[]).sort((a, b) => b.created_at.localeCompare(a.created_at)))
  }, [sc.id, sc.scope_version, sc.status]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load() }, [load])

  async function call(f: string, a: Row, ok: (s: string) => string | null) {
    setBusy(true)
    try {
      const r = await rpc(f, a), st = String((r.data as Row | null)?.status ?? (r.error ? 'error' : ''))
      const msg = ok(st)
      showToast(msg ?? (st === 'not_linked' ? L(`${who} ще не в боті — надішліть йому запрошення з «Бригада».`, `${who} ještě není v botu — pošlete mu pozvánku z «Tým».`)
        : st === 'pending' ? L('Спершу вирішіть правки на розгляді', 'Nejdřív vyřešte čekající změny') : st === 'no_lines' ? L('Немає робіт у підряді', 'Subdodávka nemá práce') : L('Не вдалося', 'Nepodařilo se')))
      reload(); await load()
    } finally { setBusy(false) }
  }
  const stage = offerStage(sc), mine = sc.owner_ok_version === sc.scope_version, his = sc.sub_ok_version === sc.scope_version
  const lineName = (id: string | null) => lines.find(l => l.id === id)?.description ?? L('рядок', 'řádek')
  const STAGE: Record<ReturnType<typeof offerStage>, [string, string]> = {
    draft: ['Чернетка: перевірте роботи й ціни для підрядника, тоді надішліть пропозицію в бот.', 'Koncept: zkontrolujte práce a ceny pro zhotovitele a pošlete nabídku do botu.'],
    offered: ['Пропозицію надіслано. Чекаємо відповіді.', 'Nabídka odeslána. Čekáme na odpověď.'],
    stale: ['Мовчить понад 48 год. Нагадайте або запропонуйте іншому.', 'Mlčí přes 48 h. Připomeňte nebo nabídněte jinému.'],
    interested: ['Зацікавився. Чекаємо день огляду.', 'Má zájem. Čekáme na den prohlídky.'],
    visit: ['Хоче подивитися об’єкт — підтвердьте день.', 'Chce se podívat na stavbu — potvrďte den.'],
    visit_ok: ['Огляд підтверджено. Після нього — правки.', 'Prohlídka potvrzena. Po ní — změny.'],
    negotiating: ['Узгоджуємо кошторис підряду.', 'Dolaďujeme rozpočet subdodávky.'],
    declined: ['Відмовився. Запропонуйте роботу іншому (скасуйте й створіть підряд з іншим підрядником).', 'Odmítl. Nabídněte práci jinému.'],
    agreed: ['Погоджено обома. Жовті правки ще не в кошторисі замовника — перенесіть їх кнопкою «➕ У кошторис замовника».', 'Sjednáno oběma. Žluté změny ještě nejsou v rozpočtu zákazníka — přeneste je tlačítkem «➕ Do rozpočtu zákazníka».'],
  }
  return <div className="sc-offer" data-component="SubcontractOffer">
    <p className={'msg' + (stage === 'stale' || stage === 'declined' ? ' warn' : '')}>{ua ? STAGE[stage][0] : STAGE[stage][1]}{sc.visit_on ? ' ' + L('Огляд: ', 'Prohlídka: ') + dm(sc.visit_on) + (sc.visit_confirmed ? ' ✓' : '') : ''}</p>
    <ol className="sc-ms">{lines.map(l => <li key={l.id}><span>{l.position}. {l.description}</span><span className="meta">{String(l.quantity).replace('.', ',')} {l.unit} × {kc(l.rate_cents)} = {kc(Math.round(l.quantity * l.rate_cents))}</span></li>)}</ol>
    {changes.length > 0 && <ul className="sc-inv">{changes.slice(0, 12).map(c => <li key={c.id} className={c.status === 'accepted' && !c.to_customer && c.kind !== 'remove' ? 'sync' : ''}>
      <span>{c.proposed_by === 'sub' ? who : L('Ви', 'Vy')}: {c.kind === 'add' ? '➕ ' + c.description + ` · ${String(c.quantity).replace('.', ',')} ${c.unit ?? ''} × ${kc(c.rate_cents ?? 0)}` : c.kind === 'remove' ? '➖ ' + lineName(c.line_id)
        : '✏️ ' + lineName(c.line_id) + (c.quantity !== null ? ` → ${String(c.quantity).replace('.', ',')}${c.unit ? ' ' + c.unit : ''}` : '') + (c.rate_cents !== null ? ` × ${kc(c.rate_cents)}` : '')}</span>
      <span className="meta">{c.status === 'pending' ? L('на розгляді', 'čeká') : c.status === 'accepted' ? L('прийнято', 'přijato') : L('відхилено', 'zamítnuto')}{c.to_customer ? ' · ' + L('у кошторисі замовника', 'v rozpočtu zákazníka') : ''}</span>
      {c.status === 'pending' && c.proposed_by === 'sub' && <><button className="btn sm primary" type="button" disabled={busy} onClick={() => void call('owner_sc_change', { p_change: c.id, p_accept: true }, s => s === 'accepted' ? L('Правку прийнято', 'Změna přijata') : null)}>✅</button>
        <button className="btn sm" type="button" disabled={busy} onClick={() => void call('owner_sc_change', { p_change: c.id, p_accept: false }, s => s === 'rejected' ? L('Правку відхилено', 'Změna zamítnuta') : null)}>↩️</button></>}
      {c.status === 'accepted' && !c.to_customer && c.kind !== 'remove' && onToCustomer && <button className="btn sm" type="button" disabled={busy} onClick={() => {
        const l = c.kind === 'add' ? { description: c.description ?? '', quantity: Number(c.quantity ?? 1), unit: c.unit ?? 'шт' } : { description: lineName(c.line_id), quantity: Number(c.quantity ?? 1), unit: c.unit ?? 'шт' }
        if (!onToCustomer(l)) return showToast(L('Кошторис замовника вже надіслано: оформіть це доповненням D… нижче', 'Rozpočet už byl odeslán: použijte dodatek D… níže'))
        void call('owner_sc_to_customer', { p_change: c.id }, s => s === 'ok' ? L('Додано в кошторис замовника — вкажіть вашу ціну (жовтий рядок)', 'Přidáno do rozpočtu zákazníka — doplňte svou cenu') : null)
      }}>{L('➕ У кошторис замовника', '➕ Do rozpočtu zákazníka')}</button>}
    </li>)}</ul>}
    {add && <div className="row">
      <label className="field"><span>{L('Робота', 'Práce')}</span><input value={add.description} onChange={e => setAdd({ ...add, description: e.target.value })} /></label>
      <label className="field"><span>{L('Кільк.', 'Mn.')}</span><input inputMode="decimal" value={add.quantity} onChange={e => setAdd({ ...add, quantity: e.target.value })} /></label>
      <label className="field"><span>{L('Од.', 'MJ')}</span><input value={add.unit} onChange={e => setAdd({ ...add, unit: e.target.value })} /></label>
      <label className="field"><span>{L('Ціна для підрядника, Kč', 'Cena pro zhotovitele, Kč')}</span><input inputMode="decimal" value={add.rate} onChange={e => setAdd({ ...add, rate: e.target.value })} /></label>
      <div className="btn-row"><button className="btn primary" type="button" disabled={busy || !add.description.trim() || toC(add.rate) <= 0} onClick={() => void call('owner_sc_propose', { p_sub: sc.id, p_kind: 'add', p_line: null, p_desc: add.description, p_qty: Number(add.quantity.replace(',', '.')) || 1, p_unit: add.unit || 'шт', p_rate: toC(add.rate), p_note: null },
        s => { if (s === 'ok') { setAdd(null); return L('Правку надіслано підряднику', 'Změna odeslána zhotoviteli') } return null })}>{L('Запропонувати', 'Navrhnout')}</button>
        <button className="btn" type="button" onClick={() => setAdd(null)}>{L('Скасувати', 'Zrušit')}</button></div>
    </div>}
    <div className="btn-row">
      {sc.status === 'draft' && <button className="btn primary" type="button" disabled={busy || !lines.length} onClick={() => void call('sc_offer_send', { p_sub: sc.id }, s => s === 'ok' ? L(`Пропозицію надіслано ${who} у бот`, `Nabídka odeslána do botu`) : null)}>{L('📨 Запропонувати роботу в боті', '📨 Nabídnout práci v botu')}</button>}
      {sc.status === 'sent' && sc.visit_on && !sc.visit_confirmed && <button className="btn primary" type="button" disabled={busy} onClick={() => void call('owner_sc_visit', { p_sub: sc.id }, s => s === 'ok' ? L('Огляд підтверджено, адресу надіслано', 'Prohlídka potvrzena, adresa odeslána') : null)}>{L(`✅ Підтвердити огляд ${dm(sc.visit_on)}`, `✅ Potvrdit prohlídku ${dm(sc.visit_on)}`)}</button>}
      {sc.status === 'sent' && !add && <button className="btn" type="button" onClick={() => setAdd({ description: '', quantity: '1', unit: 'шт', rate: '' })}>{L('+ Моя правка', '+ Moje změna')}</button>}
      {sc.status === 'sent' && <button className="btn primary" type="button" disabled={busy || mine || changes.some(c => c.status === 'pending')} onClick={() => void call('owner_sc_ok', { p_sub: sc.id }, s => s === 'agreed' ? L('🤝 Погоджено обома', '🤝 Sjednáno oběma') : s === 'ok' ? L('Ви погодили. Чекаємо підрядника.', 'Souhlasíte. Čekáme na zhotovitele.') : null)}>
        {mine ? L(`✓ Ви погодили версію ${sc.scope_version}`, `✓ Souhlasíte s verzí ${sc.scope_version}`) : L(`🤝 Погоджую версію ${sc.scope_version} · ${kc(sc.price_cents)}`, `🤝 Souhlasím s verzí ${sc.scope_version} · ${kc(sc.price_cents)}`)}</button>}
      {sc.status === 'sent' && <span className="meta">{his ? L(`${who}: ✓ погодив`, `${who}: ✓ souhlasí`) : L(`${who}: ще не погодив`, `${who}: zatím nesouhlasí`)}</span>}
    </div>
  </div>
}
