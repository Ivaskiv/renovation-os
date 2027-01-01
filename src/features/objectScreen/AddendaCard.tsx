/* ADDENDA-01: «Додатки до кошторису» — D1, D2… for work that turns up during the job. Each has rows, a customer price,
   material cost and (if a subcontractor does it) his price, so the margin of every surprise is visible before it is
   agreed. Approved → raises the contract total, adds a milestone to the subcontract, and can be invoiced with its number.
   Rules: src/domain/addenda.ts; the database trigger checks every move again. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { addCode, addMargin, addWarnings, invoiceTitle, REASON, rowCents, rowsCents, withAddenda, type AddReason, type AddRow, type Addendum, type AddStatus } from '../../domain/addenda'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
type Props = { client: Client; tenantId: string; projectId: string; language: 'ua' | 'cz'; baseCents: number; estimateVersion: number | null; showToast: (m: string) => void; onInvoiced?: () => void }
type Draft = { id: string | null; title: string; reason: AddReason; rows: AddRow[]; cost: string; sub: string; subcontract: string }

const kc = (c: number) => (c / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 0 }) + ' Kč'
const toC = (v: string) => Math.round(Number(String(v).replace(/\s/g, '').replace(',', '.')) * 100) || 0
const EMPTY_ROW: AddRow = { description: '', quantity: '', unit: 'шт', rate: '' }
const ST: Record<AddStatus, [string, string]> = { draft: ['чернетка', 'koncept'], sent: ['чекає замовника', 'čeká na zákazníka'], approved: ['погоджено', 'schváleno'], rejected: ['відхилено', 'zamítnuto'], cancelled: ['скасовано', 'zrušeno'] }

export function AddendaCard({ client, tenantId, projectId, language, baseCents, estimateVersion, showToast, onInvoiced }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c), T = (p: [string, string]) => p[ua ? 0 : 1]
  const [list, setList] = useState<Addendum[]>([]), [subs, setSubs] = useState<{ id: string; title: string; member: string }[]>([])
  const [draft, setDraft] = useState<Draft | null>(null), [busy, setBusy] = useState(false)
  const db = (t: string) => client.from(t) as unknown as { select: (c: string) => { eq: (k: string, v: string) => PromiseLike<{ data: Row[] | null; error: unknown }> }
    insert: (v: Row) => PromiseLike<{ error: unknown }>; update: (v: Row) => { eq: (k: string, v: string) => PromiseLike<{ error: unknown }> } }
  const rpc = client.rpc.bind(client) as unknown as (f: string, a: Row) => PromiseLike<{ data: unknown; error: unknown }>

  const load = useCallback(async () => {
    const [a, s, m] = await Promise.all([db('estimate_addenda').select('*').eq('project_id', projectId), db('subcontracts').select('id,title,member_id,status').eq('project_id', projectId),
      db('crew_members').select('id,name').eq('tenant_id', tenantId)])
    const names = new Map(((m.data ?? []) as Row[]).map(x => [String(x.id), String(x.name)]))
    setList(((a.data ?? []) as unknown as Addendum[]).sort((x, y) => x.number - y.number))
    setSubs(((s.data ?? []) as Row[]).filter(x => x.status !== 'cancelled').map(x => ({ id: String(x.id), title: String(x.title), member: names.get(String(x.member_id)) ?? '' })))
  }, [projectId, tenantId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load() }, [load])

  async function run(f: () => PromiseLike<{ error: unknown }>, ok: string) {
    setBusy(true)
    try { const { error } = await f(); if (error) throw error; showToast(ok); await load() }
    catch (e) { showToast(L('Не вдалося: ', 'Nepodařilo se: ') + String((e as { message?: string })?.message ?? '').replace(/^.*?(addendum_\w+|amount_exceeds_contract|company_profile_incomplete).*$/, '$1')) }
    finally { setBusy(false) }
  }
  const money = (d: Draft) => ({ customer_cents: rowsCents(d.rows.filter(r => r.description.trim())), cost_cents: toC(d.cost), sub_cents: d.subcontract ? toC(d.sub) : 0 })
  async function save() {
    if (!draft) return
    const rows = draft.rows.filter(r => r.description.trim())
    if (!draft.title.trim() || !rows.length) return showToast(L('Назва й хоча б один рядок', 'Název a aspoň jeden řádek'))
    const v = { title: draft.title.trim(), reason: draft.reason, rows, ...money(draft), subcontract_id: draft.subcontract || null }
    await run(() => draft.id ? db('estimate_addenda').update(v).eq('id', draft.id) : db('estimate_addenda').insert({ ...v, tenant_id: tenantId, project_id: projectId, number: 0 }), L('Додаток збережено', 'Dodatek uložen'))
    setDraft(null)
  }
  const move = (a: Addendum, status: AddStatus, ok: string) => run(() => db('estimate_addenda').update({ status }).eq('id', a.id), ok)
  async function invoice(a: Addendum) {
    setBusy(true)
    try {
      const r = await rpc('create_project_invoice', { p_tenant_id: tenantId, p_project_id: projectId, p_kind: 'progress', p_amount_cents: a.customer_cents, p_title: invoiceTitle(a, estimateVersion), p_due_days: 14 })
      if (r.error) throw r.error
      const id = String((r.data as Row | null)?.id ?? '')
      if (id) await db('estimate_addenda').update({ invoice_id: id }).eq('id', a.id)
      showToast(L(`Рахунок за ${addCode(a.number)} виставлено`, `Faktura za ${addCode(a.number)} vystavena`)); onInvoiced?.(); await load()
    } catch (e) {
      const m = String((e as { message?: string })?.message ?? '')
      showToast(m.includes('company_profile_incomplete') ? L('Заповніть реквізити компанії (назва, IČO, рахунок)', 'Doplňte údaje firmy (název, IČO, účet)') : L('Не вдалося виставити рахунок', 'Fakturu se nepodařilo vystavit'))
    } finally { setBusy(false) }
  }
  const sum = withAddenda(baseCents, list)
  const edit = (a: Addendum | null) => setDraft(a ? { id: a.id, title: a.title, reason: a.reason, rows: a.rows.length ? a.rows : [{ ...EMPTY_ROW }], cost: String(a.cost_cents / 100), sub: String(a.sub_cents / 100), subcontract: a.subcontract_id ?? '' }
    : { id: null, title: '', reason: 'hidden_defect', rows: [{ ...EMPTY_ROW }], cost: '0', sub: '0', subcontract: subs[0]?.id ?? '' })
  const setRow = (i: number, v: Partial<AddRow>) => draft && setDraft({ ...draft, rows: draft.rows.map((r, j) => j === i ? { ...r, ...v } : r) })

  return <section className="card" id="sec-addenda" data-component="AddendaCard">
    <div className="card-h"><h2>{L('Додатки до кошторису', 'Dodatky k rozpočtu')}</h2><span className="meta">{L('те, що виникає по ходу робіт', 'co vyvstane během prací')}</span></div>
    <div className="sc-kpis"><span>{L('Кошторис', 'Rozpočet')} <b>{kc(baseCents)}</b></span><span>{L('Додатки', 'Dodatky')} <b>{kc(sum.extra)}</b></span>
      <span>{L('Договір разом', 'Smlouva celkem')} <b>{kc(sum.total)}</b></span><span>{L('Маржа додатків', 'Marže dodatků')} <b>{kc(sum.margin)}</b></span></div>
    {sum.notInvoiced.length > 0 && <div className="note warn"><span>⚠</span><span>{L(`Погоджено, але не виставлено замовнику: ${sum.notInvoiced.map(a => addCode(a.number)).join(', ')} — гроші можуть загубитися.`, `Schváleno, ale nefakturováno: ${sum.notInvoiced.map(a => addCode(a.number)).join(', ')} — peníze se mohou ztratit.`)}</span></div>}
    <ul className="sc-inv">{list.map(a => {
      const w = addWarnings(a), sub = subs.find(s => s.id === a.subcontract_id)
      return <li key={a.id} className="ad-item">
        <span><b>{addCode(a.number)}</b> · {a.title}<small className="meta"> · {T(REASON[a.reason])}{a.proposed_by_member ? ' · ' + L('запропонував підрядник', 'navrhl zhotovitel') : ''}</small></span>
        <span className="meta">{L('замовнику', 'zákazník')} {kc(a.customer_cents)} · {L('матеріал', 'materiál')} {kc(a.cost_cents)}{sub ? ` · ${sub.member} ${kc(a.sub_cents)}` : ''} · {L('маржа', 'marže')} <b className={addMargin(a) < 0 ? 'bad' : ''}>{kc(addMargin(a))}</b> · {T(ST[a.status])}</span>
        {w.includes('loss') && <small className="bad">{L('Збиток: підніміть ціну для замовника.', 'Ztráta: zvyšte cenu pro zákazníka.')}</small>}
        {w.includes('no_price') && <small className="bad">{L('Немає ціни для замовника — цю роботу оплатите ви.', 'Chybí cena pro zákazníka — tuto práci zaplatíte vy.')}</small>}
        <span className="btn-row">
          {(a.status === 'draft' || a.status === 'rejected') && <button className="btn sm" type="button" disabled={busy} onClick={() => edit(a)}>{L('Редагувати', 'Upravit')}</button>}
          {a.status === 'rejected' && <button className="btn sm" type="button" disabled={busy} onClick={() => void move(a, 'draft', L('Повернуто в чернетку', 'Vráceno do konceptu'))}>{L('Переробити', 'Přepracovat')}</button>}
          {a.status === 'draft' && <button className="btn sm primary" type="button" disabled={busy} onClick={() => void move(a, 'sent', L('Надіслано замовнику', 'Odesláno zákazníkovi'))}>{L('Надіслати замовнику', 'Odeslat zákazníkovi')}</button>}
          {a.status === 'draft' && <button className="btn sm" type="button" disabled={busy} onClick={() => void move(a, 'cancelled', L('Скасовано', 'Zrušeno'))}>{L('Скасувати', 'Zrušit')}</button>}
          {a.status === 'sent' && <><button className="btn sm primary" type="button" disabled={busy} onClick={() => void move(a, 'approved', L(`${addCode(a.number)} погоджено`, `${addCode(a.number)} schváleno`))}>{L('Замовник погодив', 'Zákazník schválil')}</button>
            <button className="btn sm" type="button" disabled={busy} onClick={() => void move(a, 'rejected', L('Відхилено', 'Zamítnuto'))}>{L('Відхилив', 'Zamítl')}</button></>}
          {a.status === 'approved' && !a.invoice_id && a.customer_cents > 0 && <button className="btn sm primary" type="button" disabled={busy} onClick={() => void invoice(a)}>{L(`Рахунок за ${addCode(a.number)}`, `Faktura za ${addCode(a.number)}`)}</button>}
          {a.invoice_id && <span className="meta">✓ {L('у рахунку', 'fakturováno')}</span>}
        </span>
      </li>
    })}</ul>
    {!draft && <button className="btn" type="button" disabled={busy} onClick={() => edit(null)}>{L('+ Додаток (vícepráce)', '+ Dodatek (vícepráce)')}</button>}
    {draft && <div className="sc-form">
      <div className="row">
        <label className="field"><span>{L('Що сталося', 'Co se stalo')}</span><input value={draft.title} maxLength={160} placeholder={L('напр. новий ввідний кабель від лічильника', 'např. nový přívod od elektroměru')} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
        <label className="field"><span>{L('Причина', 'Důvod')}</span><select value={draft.reason} onChange={e => setDraft({ ...draft, reason: e.target.value as AddReason })}>{(Object.keys(REASON) as AddReason[]).map(k => <option key={k} value={k}>{T(REASON[k])}</option>)}</select></label>
      </div>
      {draft.rows.map((r, i) => <div className="row ad-row" key={i}>
        <label className="field"><span>{L('Робота для замовника', 'Práce pro zákazníka')}</span><input value={r.description} onChange={e => setRow(i, { description: e.target.value })} /></label>
        <label className="field"><span>{L('К-сть', 'Množ.')}</span><input inputMode="decimal" value={r.quantity} onChange={e => setRow(i, { quantity: e.target.value })} /></label>
        <label className="field"><span>{L('Од.', 'Jedn.')}</span><input value={r.unit} onChange={e => setRow(i, { unit: e.target.value })} /></label>
        <label className="field"><span>{L('Ціна, Kč', 'Cena, Kč')}</span><input inputMode="decimal" value={r.rate} onChange={e => setRow(i, { rate: e.target.value })} /></label>
        <span className="meta">{kc(rowCents(r))}</span>
      </div>)}
      <button className="btn sm link" type="button" onClick={() => setDraft({ ...draft, rows: [...draft.rows, { ...EMPTY_ROW }] })}>{L('+ рядок', '+ řádek')}</button>
      <div className="row">
        <label className="field"><span>{L('Матеріал (ваші витрати), Kč', 'Materiál (vaše náklady), Kč')}</span><input inputMode="decimal" value={draft.cost} onChange={e => setDraft({ ...draft, cost: e.target.value })} /></label>
        <label className="field"><span>{L('Хто робить', 'Kdo provede')}</span><select value={draft.subcontract} onChange={e => setDraft({ ...draft, subcontract: e.target.value })}><option value="">{L('своя бригада', 'vlastní parta')}</option>{subs.map(s => <option key={s.id} value={s.id}>{s.member} · {L('підряд', 'subdodávka')}</option>)}</select></label>
        {draft.subcontract && <label className="field"><span>{L('Ціна підрядника, Kč', 'Cena zhotovitele, Kč')}</span><input inputMode="decimal" value={draft.sub} onChange={e => setDraft({ ...draft, sub: e.target.value })} /></label>}
      </div>
      {(() => { const m = money(draft); return <p className="msg">{L('Замовнику', 'Zákazník')} {kc(m.customer_cents)} − {L('матеріал', 'materiál')} {kc(m.cost_cents)}{m.sub_cents ? ` − ${L('підрядник', 'zhotovitel')} ${kc(m.sub_cents)}` : ''} = <b className={addMargin(m) < 0 ? 'bad' : ''}>{kc(addMargin(m))}</b> {L('маржа', 'marže')}</p> })()}
      <div className="btn-row"><button className="btn primary" type="button" disabled={busy} onClick={() => void save()}>{L('Зберегти чернетку', 'Uložit koncept')}</button><button className="btn" type="button" onClick={() => setDraft(null)}>{L('Скасувати', 'Zrušit')}</button></div>
    </div>}
  </section>
}
