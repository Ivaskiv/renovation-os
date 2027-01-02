/* SUBCONTRACT-01: «Підряд» on the object — an OSVČ subcontractor works for a result: scope from the estimate, fixed price
   split into milestones with deadlines, advance, his invoices, payment. No shifts and no payroll for him (švarcsystém).
   Rules: src/domain/subcontract.ts; the database triggers check every status move again. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { readDnaTerms } from '../dna/service'
import { PayDialog, type PayTarget } from '../finance/PayDialog'
import { ownerTermsMap } from '../../domain/i18n/dna'
import { translateCs } from '../../domain/i18n/translate'
import { SubcontractOffer, type OfferSc } from './SubcontractOffer'
import { linesFromEstimate, linesTotal } from '../../domain/subOffer'
import { blockers, contractText, msTitle, unpaidVatRisk, daysLate, invoiceCanApprove, money, overdue, planMilestones, VAT_TEXT, type Milestone, type ScInvoice, type ScStatus, type Subcontract, type VatMode } from '../../domain/subcontract'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
type WorkRow = { stableId?: string; description?: string; category?: string; quantity?: string; rate?: string; unit?: string }
type Props = { client: Client; tenantId: string; projectId: string; projectName: string; address: string; language: 'ua' | 'cz'; work: WorkRow[]; showToast: (m: string) => void
  onToCustomer?: (line: { description: string; quantity: number; unit: string }) => boolean
  onLabor?: (subs: { id: string; title: string; who: string; price_cents: number }[]) => void }
type Member = { id: string; name: string; engagement: string | null; trade: string | null; bank_account: string | null }

const kc = (c: number) => (c / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 0 }) + ' Kč'
const toC = (v: string) => Math.round(Number(String(v).replace(/\s/g, '').replace(',', '.')) * 100) || 0
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date())
const rowTotal = (r: WorkRow) => { const q = Number(String(r.quantity ?? '').replace(',', '.')), p = Number(String(r.rate ?? '').replace(',', '.')) || 0; return Math.round((r.quantity ? q * p : p) * 100) }
const isElectric = (r: WorkRow) => !/ревіз|reviz/i.test(`${r.category ?? ''} ${r.description ?? ''}`) && !/матеріал|materiál|закупівл|nákup/i.test(`${r.category ?? ''} ${r.description ?? ''}`) && /електр|elektr|розетк|кабел|щит|rozvad|zásuv|vypína|svítid/i.test(`${r.category ?? ''} ${r.description ?? ''}`)

const ST: Record<ScStatus, [string, string]> = { draft: ['чернетка', 'koncept'], sent: ['надіслано підряднику', 'odesláno zhotoviteli'], agreed: ['погоджено, підписано', 'sjednáno, podepsáno'],
  in_progress: ['у роботі', 'probíhá'], done: ['завершено', 'dokončeno'], cancelled: ['скасовано', 'zrušeno'] }
const MS: Record<Milestone['status'], [string, string]> = { planned: ['заплановано', 'plán'], submitted: ['здано на перевірку', 'předáno ke kontrole'], accepted: ['прийнято', 'převzato'], rejected: ['повернуто на доробку', 'vráceno'] }
const IS: Record<ScInvoice['status'], [string, string]> = { received: ['отримано', 'přijata'], approved: ['до оплати', 'k úhradě'], paid: ['оплачено', 'zaplaceno'], rejected: ['відхилено', 'zamítnuta'] }
const BL: Record<ReturnType<typeof blockers>[number], [string, string]> = { no_price: ['вкажіть ціну', 'zadejte cenu'], no_milestones: ['додайте етапи', 'přidejte etapy'],
  sum_mismatch: ['сума етапів ≠ ціні', 'součet etap ≠ cena'], no_dates: ['дати всіх етапів', 'termíny všech etap'], open_milestones: ['прийміть усі етапи', 'převezměte všechny etapy'] }

export function SubcontractCard({ client, tenantId, projectId, projectName, address, language, work, showToast, onToCustomer, onLabor }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c), T = (p: [string, string]) => p[ua ? 0 : 1]
  const [list, setList] = useState<Subcontract[]>([]), [ms, setMs] = useState<Milestone[]>([]), [inv, setInv] = useState<ScInvoice[]>([])
  const [members, setMembers] = useState<Member[]>([]), [busy, setBusy] = useState(false), [form, setForm] = useState<null | { member: string; price: string; advance: string; vat: VatMode; start: string }>(null)
  const [pay, setPay] = useState<PayTarget | null>(null)
  const [newInv, setNewInv] = useState<null | { sc: string; kind: ScInvoice['kind']; milestone: string; number: string; amount: string; due: string }>(null)
  const scope = work.filter(isElectric), scopeCustomer = scope.reduce((s, r) => s + rowTotal(r), 0)
  const db = (t: string) => client.from(t) as unknown as { select: (c: string) => { eq: (k: string, v: string) => PromiseLike<{ data: Row[] | null; error: unknown }> }
    insert: (v: Row | Row[]) => { select: (c: string) => PromiseLike<{ data: Row[] | null; error: unknown }> } & PromiseLike<{ error: unknown }>
    update: (v: Row) => { eq: (k: string, v: string) => PromiseLike<{ error: unknown }> } }

  /* SHIFT-01: the subcontractor's force-majeure request — one tap moves this and later deadlines, he is told in the bot. */
  async function shiftMs(m: Milestone, approve: boolean) {
    const r = await (client.rpc.bind(client) as unknown as (f: string, a: Record<string, unknown>) => PromiseLike<{ data: { status?: string; later?: number } | null; error: unknown }>)('owner_ms_shift', { p_milestone: m.id, p_approve: approve })
    if (r.error) { showToast(L('Не вдалося. Спробуйте ще раз.', 'Nepodařilo se. Zkuste znovu.')); return }
    showToast(approve ? L(`Дедлайн перенесено${r.data?.later ? `, наступних етапів зсунуто: ${r.data.later}` : ''}`, `Termín posunut${r.data?.later ? `, posunuto dalších etap: ${r.data.later}` : ''}`) : L('Дедлайн лишився', 'Termín zůstává'))
    void load()
  }
  const load = useCallback(async () => {
    const [s, m] = await Promise.all([db('subcontracts').select('*').eq('project_id', projectId), db('crew_members').select('id,name,engagement,trade,active,is_demo,bank_account').eq('tenant_id', tenantId)])
    const scs = (s.data ?? []) as unknown as Subcontract[]
    setList(scs); setMembers(((m.data ?? []) as Row[]).filter(x => x.active !== false && !x.is_demo && !String(x.name ?? '').startsWith('ДЕМО')) as unknown as Member[])
    if (!scs.length) { setMs([]); setInv([]); return }
    const [a, b] = await Promise.all([db('subcontract_milestones').select('*').eq('tenant_id', tenantId), db('subcontract_invoices').select('*').eq('tenant_id', tenantId)])
    const ids = new Set(scs.map(x => x.id))
    setMs(((a.data ?? []) as unknown as Milestone[]).filter(x => ids.has(x.subcontract_id)).sort((x, y) => x.position - y.position))
    setInv(((b.data ?? []) as unknown as ScInvoice[]).filter(x => ids.has(x.subcontract_id)))
  }, [projectId, tenantId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load() }, [load])
  /* SUB-LABOR: agreed work is the labour cost — reported to the object so «Праця» is filled by itself */
  useEffect(() => {
    const live = list.filter(x => ['agreed', 'in_progress', 'done'].includes(x.status) && x.price_cents > 0)
    if (live.length && onLabor) onLabor(live.map(x => ({ id: x.id, title: x.title, who: members.find(p => p.id === x.member_id)?.name ?? '', price_cents: x.price_cents })))
  }, [list, members]) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(f: () => PromiseLike<{ error: unknown }>, ok: string) {
    setBusy(true)
    try { const { error } = await f(); if (error) throw error; showToast(ok); await load() }
    catch (e) { showToast(L('Не вдалося: ', 'Nepodařilo se: ') + String((e as { message?: string })?.message ?? '').replace(/^.*?(subcontract_\w+|milestone_status.*|sc_\w+).*$/, '$1')) }
    finally { setBusy(false) }
  }
  async function create() {
    if (!form) return
    const price = toC(form.price), who = members.find(m => m.id === form.member)
    if (!who || price <= 0) return showToast(L('Оберіть підрядника й ціну', 'Vyberte zhotovitele a cenu'))
    setBusy(true)
    try {
      const r = await db('subcontracts').insert({ tenant_id: tenantId, project_id: projectId, member_id: who.id, title: 'Kompletní výměna elektroinstalace', scope_rows: scope.map(x => x.stableId).filter(Boolean),
        price_cents: price, advance_cents: Math.min(price, toC(form.advance)), vat_mode: form.vat, penalty_per_day_cents: 50000 }).select('id')
      if (r.error || !r.data?.[0]) throw r.error
      const id = String(r.data[0].id)
      /* SUB-OFFER-01: his lines at his price (share of the customer's rates); the price then follows the lines */
      const lines = linesFromEstimate(scope, scopeCustomer > 0 ? price / scopeCustomer : 0.7), sum = linesTotal(lines)
      const e = await db('subcontract_milestones').insert(planMilestones(sum > 0 ? sum : price, form.start).map(m => ({ ...m, tenant_id: tenantId, subcontract_id: id })))
      if (e.error) throw e.error
      if (lines.length) { const l = await db('subcontract_lines').insert(lines.map(x => ({ ...x, tenant_id: tenantId, subcontract_id: id }))); if (l.error) throw l.error
        if (sum > 0 && sum !== price) await db('subcontracts').update({ price_cents: sum, advance_cents: Math.min(sum, toC(form.advance)) }).eq('id', id) }
      setForm(null); showToast(L('Підряд створено: роботи з цінами для підрядника й 4 етапи. Перевірте й надішліть пропозицію.', 'Subdodávka vytvořena: práce s cenami a 4 etapy. Zkontrolujte a pošlete nabídku.')); await load()
    } catch { showToast(L('Не вдалося створити підряд', 'Subdodávku se nepodařilo vytvořit')) } finally { setBusy(false) }
  }
  const setSc = (sc: Subcontract, v: Row, ok: string) => run(() => db('subcontracts').update(v).eq('id', sc.id), ok)
  const setM = (m: Milestone, v: Row, ok: string) => run(() => db('subcontract_milestones').update(v).eq('id', m.id), ok)
  const setI = (i: ScInvoice, v: Row, ok: string) => run(() => db('subcontract_invoices').update(v).eq('id', i.id), ok)
  async function printContract(sc: Subcontract, own: Milestone[], who: Member | undefined) {
    const w = window.open('', '_blank'); if (!w) return showToast(L('Дозвольте спливні вікна', 'Povolte vyskakovací okna'))
    const [r, t, terms] = await Promise.all([db('tenant_company_profiles').select('legal_name,ico,street_address,city').eq('tenant_id', tenantId), db('tenants').select('name').eq('id', tenantId),
      readDnaTerms(client, tenantId).then(ownerTermsMap).catch(() => ({} as Record<string, string>))])
    const c = (r.data?.[0] ?? {}) as Row, cs = (x: string) => translateCs(x, terms).text
    const lines = scope.map(x => cs(String(x.description ?? ''))), left = [...lines, cs(projectName)].filter(x => /[а-яіїєґ]/i.test(x))
    const text = contractText(sc, own, { objednatel: { name: String(c.legal_name || (t.data?.[0] as Row | undefined)?.name || ''), ico: (c.ico as string) || null, address: [c.street_address, c.city].filter(Boolean).join(', ') },
      zhotovitel: { name: who?.name ?? '' }, object: cs(projectName), address: address ? cs(address) : null, scope: lines, today: today() })
    w.document.title = 'Smlouva o dílo'
    const pre = w.document.createElement('pre'); pre.style.cssText = 'font:14px/1.5 system-ui;white-space:pre-wrap;max-width:780px;margin:32px auto'; pre.textContent = text; w.document.body.append(pre)
    if (!c.ico) showToast(L('Договір без IČO компанії: заповніть «Реквізити компанії» в кабінеті власника', 'Smlouva bez IČO firmy: doplňte údaje firmy v účtu majitele'))
    else if (left.length) showToast(L(`Без чеського перекладу: ${left.length} рядк. — додайте в «Мої роботи й ціни»`, `Bez českého překladu: ${left.length} řádků — doplňte v «Moje práce a ceny»`))
  }
  /* PAY-01: one payout row per invoice (unique in the database), then the pay dialog */
  async function startPay(i: ScInvoice, who: Member | undefined, sc: Subcontract) {
    if (!who) return
    setBusy(true)
    try {
      const have = await db('crew_payouts').select('id,paid_on').eq('sc_invoice_id', i.id)
      let id = String(have.data?.[0]?.id ?? '')
      if (!id) {
        const r = await db('crew_payouts').insert({ tenant_id: tenantId, member_id: who.id, month: today().slice(0, 8) + '01', kind: 'invoice', amount_cents: i.amount_cents, sc_invoice_id: i.id, note: ('Faktura ' + (i.number ?? '')).slice(0, 200) }).select('id')
        if (r.error || !r.data?.[0]) throw r.error
        id = String(r.data[0].id)
      }
      setPay({ payoutId: id, memberId: who.id, memberName: who.name, bankAccount: who.bank_account, amountCents: i.amount_cents, what: `Faktura ${i.number ?? ''} · ${sc.title}`.slice(0, 60), invoiceNumber: i.number })
    } catch { showToast(L('Не вдалося почати оплату', 'Platbu se nepodařilo zahájit')) } finally { setBusy(false) }
  }
  const d = today()
  return <section className="card" id="sec-subcontract" data-component="SubcontractCard">
    <div className="card-h"><h2>{L('Підряд (OSVČ)', 'Subdodávka (OSVČ)')}</h2><span className="meta">{L('робота за результат, не за години', 'práce za výsledek, ne za hodiny')}</span></div>
    {!list.length && !form && <>
      <p className="msg">{L(`Електрика в кошторисі: ${scope.length} рядк. на ${kc(scopeCustomer)} для замовника. Передайте її підряднику з ціною й етапами.`, `Elektro v rozpočtu: ${scope.length} řádků za ${kc(scopeCustomer)} pro zákazníka. Předejte ji zhotoviteli s cenou a etapami.`)}</p>
      <button className="btn primary" type="button" disabled={busy || !members.length} onClick={() => setForm({ member: members.find(m => m.engagement === 'osvc')?.id ?? '', price: String(Math.round(scopeCustomer * 0.7 / 100)), advance: '0', vat: 'unknown', start: d })}>{L('+ Віддати електрику на підряд', '+ Zadat elektro subdodavateli')}</button></>}
    {form && <div className="sc-form">
      <div className="row">
        <label className="field"><span>{L('Підрядник', 'Zhotovitel')}</span><select value={form.member} onChange={e => setForm({ ...form, member: e.target.value })}><option value="">—</option>{members.map(m => <option key={m.id} value={m.id}>{m.name}{m.engagement === 'osvc' ? ' · OSVČ' : ''}</option>)}</select></label>
        <label className="field"><span>{L('Ціна підряду, Kč', 'Cena díla, Kč')}</span><input inputMode="decimal" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></label>
        <label className="field"><span>{L('Аванс, Kč', 'Záloha, Kč')}</span><input inputMode="decimal" value={form.advance} onChange={e => setForm({ ...form, advance: e.target.value })} /></label>
        <label className="field"><span>{L('Старт', 'Začátek')}</span><input type="date" value={form.start} onChange={e => setForm({ ...form, start: e.target.value })} /></label>
        <label className="field"><span>{L('ПДВ', 'DPH')}</span><select value={form.vat} onChange={e => setForm({ ...form, vat: e.target.value as VatMode })}>
          <option value="unknown">{L('не знаю', 'nevím')}</option><option value="reverse_charge">{L('обидва платники', 'oba plátci')}</option><option value="no_vat">{L('підрядник не платник', 'zhotovitel neplátce')}</option><option value="standard">{L('з ПДВ 21 %', 's DPH 21 %')}</option></select></label>
      </div>
      {form.member && members.find(m => m.id === form.member)?.engagement !== 'osvc' && <div className="note warn"><span>⚠</span><span>{L('У профілі цієї людини форма не OSVČ. Підряд — лише для OSVČ; змініть форму в профілі.', 'Tato osoba nemá v profilu formu OSVČ. Subdodávka je jen pro OSVČ; změňte formu v profilu.')}</span></div>}
      <p className="msg">{T(VAT_TEXT[form.vat])} {toC(form.price) > 0 && scopeCustomer > 0 && L(`Ваша маржа на електриці: ${kc(scopeCustomer - toC(form.price))}.`, `Vaše marže na elektro: ${kc(scopeCustomer - toC(form.price))}.`)}</p>
      <div className="btn-row"><button className="btn primary" type="button" disabled={busy} onClick={() => void create()}>{L('Створити з 4 етапами', 'Vytvořit se 4 etapami')}</button><button className="btn" type="button" onClick={() => setForm(null)}>{L('Скасувати', 'Zrušit')}</button></div>
    </div>}
    {list.map(sc => {
      const own = ms.filter(m => m.subcontract_id === sc.id), bills = inv.filter(i => i.subcontract_id === sc.id), who = members.find(m => m.id === sc.member_id), $ = money(sc, bills)
      const next = sc.status === 'draft' ? 'sent' : sc.status === 'sent' ? 'agreed' : sc.status === 'agreed' ? 'in_progress' : sc.status === 'in_progress' ? 'done' : null
      const block = next ? blockers(sc, own, next) : [], editable = sc.status === 'draft'
      return <div key={sc.id} className="sc-item">
        <div className="sc-head"><b>{who?.name ?? '—'} · {language === 'ua' && sc.title === 'Kompletní výměna elektroinstalace' ? 'Повна заміна електропроводки' : sc.title}</b><span className="meta">{T(ST[sc.status])}</span></div>
        <div className="sc-kpis"><span>{L('Ціна', 'Cena')} <b>{kc($.price)}</b></span><span>{L('Оплачено', 'Zaplaceno')} <b>{kc($.paid)}</b></span><span>{L('До оплати', 'K úhradě')} <b>{kc($.toPay)}</b></span><span>{L('Лишилось', 'Zbývá')} <b>{kc($.left)}</b></span>
          {scopeCustomer > 0 && <span>{L('Маржа', 'Marže')} <b>{kc(scopeCustomer - sc.price_cents)}</b></span>}</div>
        <p className="msg">{T(VAT_TEXT[sc.vat_mode])}{sc.advance_cents > 0 ? ' ' + L(`Аванс за договором: ${kc(sc.advance_cents)}.`, `Záloha dle smlouvy: ${kc(sc.advance_cents)}.`) : ''}</p>
        {(sc.status === 'draft' || sc.status === 'sent' || sc.status === 'agreed') && <SubcontractOffer client={client} sc={sc as unknown as OfferSc} who={who?.name ?? ''} language={language} showToast={showToast} reload={() => void load()} onToCustomer={onToCustomer} />}
        <ol className="sc-ms">{own.map(m => <li key={m.id} className={overdue(m, d) ? 'late' : m.status}>
          <span>{msTitle(m.title, ua)}</span>
          {editable ? <><input type="date" aria-label={L('Дедлайн', 'Termín')} value={m.due_date ?? ''} onChange={e => void setM(m, { due_date: e.target.value || null }, L('Дату змінено', 'Termín změněn'))} />
            <input inputMode="decimal" aria-label={L('Ціна етапу', 'Cena etapy')} defaultValue={String(m.price_cents / 100)} onBlur={e => toC(e.target.value) !== m.price_cents && void setM(m, { price_cents: toC(e.target.value) }, L('Ціну етапу змінено', 'Cena etapy změněna'))} /></>
            : <span className="meta">{m.due_date ? m.due_date.split('-').reverse().join('.') : '—'} · {kc(m.price_cents)} · {T(MS[m.status])}{overdue(m, d) ? ' · ' + L(`прострочено ${daysLate(m, d)} дн.`, `zpoždění ${daysLate(m, d)} dní`) : ''}</span>}
          {sc.status === 'in_progress' && (m.status === 'planned' || m.status === 'rejected') && <button className="btn sm" type="button" disabled={busy} onClick={() => void setM(m, { status: 'submitted' }, L('Етап здано на перевірку', 'Etapa předána'))}>{L('Здано', 'Předáno')}</button>}
          {sc.status === 'in_progress' && m.status === 'submitted' && <><button className="btn sm primary" type="button" disabled={busy} onClick={() => void setM(m, { status: 'accepted' }, L('Етап прийнято', 'Etapa převzata'))}>{L('Прийняти', 'Převzít')}</button>
            <button className="btn sm" type="button" disabled={busy} onClick={() => void setM(m, { status: 'rejected' }, L('Повернуто на доробку', 'Vráceno k dopracování'))}>{L('Повернути', 'Vrátit')}</button></>}
          {m.proposed_due && <span className="sc-shift">📅 {L('Просить перенести на', 'Žádá posun na')} <b>{m.proposed_due.split('-').reverse().join('.')}</b>{m.proposed_reason ? ` — ${m.proposed_reason}` : ''}
            <button className="btn sm primary" type="button" disabled={busy} onClick={() => void shiftMs(m, true)}>{L('Погодити', 'Schválit')}</button>
            <button className="btn sm" type="button" disabled={busy} onClick={() => void shiftMs(m, false)}>{L('Ні', 'Ne')}</button></span>}
        </li>)}</ol>
        {bills.length > 0 && <ul className="sc-inv">{bills.map(i => <li key={i.id}><span>{i.number || L('фактура', 'faktura')} · {i.kind === 'advance' ? L('аванс', 'záloha') : i.kind === 'final' ? L('кінцева', 'konečná') : i.kind === 'extra' ? L('vícepráce', 'vícepráce') : msTitle(own.find(m => m.id === i.milestone_id)?.title ?? L('етап', 'etapa'), ua)}</span>
          <b>{kc(i.amount_cents)}</b><span className="meta">{T(IS[i.status])}{i.due_on ? ' · ' + L('до ', 'do ') + i.due_on.split('-').reverse().join('.') : ''}</span>
          {i.status === 'received' && <button className="btn sm" type="button" disabled={busy || !invoiceCanApprove(i, own, sc)} title={invoiceCanApprove(i, own, sc) ? '' : L('Спершу прийміть етап', 'Nejdřív převezměte etapu')} onClick={() => void setI(i, { status: 'approved' }, L('Фактуру підтверджено', 'Faktura schválena'))}>{L('Підтвердити', 'Schválit')}</button>}
          {i.status === 'approved' && <button className="btn sm primary" type="button" disabled={busy} onClick={() => void startPay(i, who, sc)}>{L('💸 Оплатити', '💸 Zaplatit')}</button>}
        </li>)}</ul>}
        {newInv?.sc === sc.id && <div className="row">
          <label className="field"><span>{L('Що', 'Co')}</span><select value={newInv.kind} onChange={e => setNewInv({ ...newInv, kind: e.target.value as ScInvoice['kind'] })}><option value="advance">{L('аванс', 'záloha')}</option><option value="milestone">{L('етап', 'etapa')}</option><option value="final">{L('кінцева', 'konečná')}</option><option value="extra">{L('vícepráce', 'vícepráce')}</option></select></label>
          {newInv.kind === 'milestone' && <label className="field"><span>{L('Етап', 'Etapa')}</span><select value={newInv.milestone} onChange={e => { const m = own.find(x => x.id === e.target.value); setNewInv({ ...newInv, milestone: e.target.value, amount: m ? String(m.price_cents / 100) : newInv.amount }) }}><option value="">—</option>{own.map(m => <option key={m.id} value={m.id}>{msTitle(m.title, ua)}</option>)}</select></label>}
          <label className="field"><span>{L('Номер фактури', 'Číslo faktury')}</span><input value={newInv.number} onChange={e => setNewInv({ ...newInv, number: e.target.value })} /></label>
          <label className="field"><span>{L('Сума, Kč', 'Částka, Kč')}</span><input inputMode="decimal" value={newInv.amount} onChange={e => setNewInv({ ...newInv, amount: e.target.value })} /></label>
          <label className="field"><span>{L('Сплатити до', 'Splatnost')}</span><input type="date" value={newInv.due} onChange={e => setNewInv({ ...newInv, due: e.target.value })} /></label>
          <div className="btn-row"><button className="btn primary" type="button" disabled={busy || toC(newInv.amount) <= 0 || (newInv.kind === 'milestone' && !newInv.milestone)} onClick={() => void run(async () => { const r = await db('subcontract_invoices').insert({ tenant_id: tenantId, subcontract_id: sc.id, kind: newInv.kind, milestone_id: newInv.kind === 'milestone' ? newInv.milestone : null, number: newInv.number || null, amount_cents: toC(newInv.amount), issued_on: d, due_on: newInv.due || null }); if (!r.error) setNewInv(null); return r }, L('Фактуру підрядника записано', 'Faktura zhotovitele zapsána'))}>{L('Записати', 'Zapsat')}</button>
            <button className="btn" type="button" onClick={() => setNewInv(null)}>{L('Скасувати', 'Zrušit')}</button></div>
        </div>}
        {unpaidVatRisk(bills, d).length > 0 && <div className="note warn"><span>⚠</span><span>{L('Неоплачена фактура підрядника: якщо ви платник ПДВ, через 3 місяці після строку оплати треба повернути відрахований ПДВ (§ 74b, з 2027). Оплатіть вчасно.', 'Neuhrazená faktura zhotovitele: jste-li plátce DPH, 3 měsíce po splatnosti musíte vrátit uplatněný odpočet (§ 74b, od 2027). Uhraďte včas.')}</span></div>}
        {block.length > 0 && !(next === 'done' && own.some(m => m.status === 'planned' || m.status === 'rejected')) && <div className="note warn"><span>⚠</span><span>{L('Щоб рухатись далі: ', 'Pro další krok: ')}{block.map(b => T(BL[b])).join(', ')}.</span></div>}
        <div className="btn-row">
          {next && next !== 'sent' && next !== 'agreed' && !(next === 'done' && own.some(m => m.status === 'planned' || m.status === 'rejected')) && <button className="btn primary" type="button" disabled={busy || block.length > 0} onClick={() => void setSc(sc, { status: next }, T(ST[next]))}>
            {next === 'in_progress' ? L('Почати роботи', 'Zahájit práce') : L('Прийняти весь підряд', 'Převzít celé dílo')}</button>}
          <button className="btn" type="button" onClick={() => void printContract(sc, own, who)}>{L('Договір (smlouva o dílo)', 'Smlouva o dílo')}</button>
          {sc.status !== 'draft' && sc.status !== 'sent' && sc.status !== 'cancelled' && !newInv && <button className="btn" type="button" onClick={() => setNewInv({ sc: sc.id, kind: $.advancePaid < sc.advance_cents && !bills.some(b => b.kind === 'advance') ? 'advance' : 'milestone', milestone: '', number: '', amount: $.advancePaid < sc.advance_cents && !bills.some(b => b.kind === 'advance') ? String(sc.advance_cents / 100) : '', due: '' })}>{L('+ Фактура підрядника', '+ Faktura zhotovitele')}</button>}
          {(sc.status === 'draft' || sc.status === 'sent') && <button className="btn" type="button" disabled={busy} onClick={() => void setSc(sc, { status: 'cancelled' }, L('Підряд скасовано', 'Subdodávka zrušena'))}>{L('Скасувати підряд', 'Zrušit subdodávku')}</button>}
        </div>
      </div>
    })}
    {pay && <PayDialog client={client} language={language} target={pay} onClose={paid => { setPay(null); if (paid) void load() }} />}
  </section>
}
