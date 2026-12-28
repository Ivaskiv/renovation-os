import { useT } from '../../shared/i18n/useT'
import { useState } from 'react'
import { invoiceTotals, lifecycleError, useLifecycle, type Invoice, type InvoiceKind } from './useLifecycle'
import { czDate, czk, invoiceDocKind, printInvoice } from './invoicePdf'
import { fmtDate, fmt, marginCalc, num, pct, toCents, type ObjectState, type Readiness } from '../../domain/objectScreen'
import type { Run } from './types'
import type { createClient } from '@supabase/supabase-js'
import { CompanyProfileEditor } from '../company/CompanyProfile'
import { INVOICE_REQUIRED } from '../company/requiredFields'

function Req({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <div className="ck" style={{ gridTemplateColumns: '1fr' }}><span style={{ display: 'flex', gap: 9, padding: '4px 0' }}><span style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid ' + (ok ? 'var(--ok)' : 'var(--line)'), background: ok ? 'var(--ok)' : 'transparent', flex: 'none', marginTop: 3 }}></span><span>{children}</span></span></div>
}

const STATUS_UA = { draft: 'чернетка', sent: 'надіслано', approved: 'погоджено', rejected: 'відхилено' } as const

export function SendCard({ language, S, R, busy, invoices, run }: { language: 'ua' | 'cz'; S: ObjectState; R: Readiness; busy: boolean; invoices: Invoice[]; run: Run }) {
  const t = useT(language)
  const c = R.c, gate = c[1].ok && c[2].ok && c[3].ok && c[5].ok, missing: string[] = []
  if (!c[1].ok || !c[2].ok) missing.push('повний кошторис'); if (!c[3].ok) missing.push('контакт замовника'); if (!c[5].ok) missing.push('договірна ціна')
  const Pn = num(S.price), Pc = Pn > 0 ? toCents(Pn) : 0, M = marginCalc(Pc, R.C, S.target), bud = num(S.project.budget)
  const st = S.version.status, hasInvoices = invoices.some(i => i.status !== 'cancelled')
  return <section className="card" id="sec-send" data-component="SendCard"><div className="card-h"><h2>{t("Кошторис для замовника")}</h2><span className="meta">v{S.version.n} · {t(STATUS_UA[st])}{S.version.sentAt ? ' · ' + fmtDate(S.version.sentAt.slice(0, 10)) : ''}</span></div>
    {(st === 'draft' || st === 'rejected') && <>
      <Req ok={c[1].ok && c[2].ok}>{t("Кошторис заповнений, усі рядки враховані")}</Req><Req ok={c[3].ok}>{t("Є контакт замовника")}</Req><Req ok={c[5].ok}>{t("Вказана договірна ціна")}</Req>
      {st === 'rejected' && <div className="note warn"><span>⚠</span><span>{t('Замовник відхилив v' + S.version.n + '. Внесіть правки — наступне надсилання створить v' + (S.version.n + 1) + '.')}</span></div>}
      {M.state === 'ok' && M.status !== 'ok' && <div className="note warn"><span>⚠</span><span>{t('Маржа ' + pct(M.m) + ' нижче цілі ' + S.target + ' %. Надсилання не блокується, але перегляньте ціну або витрати.')}</span></div>}
      {Pc > 0 && bud > 0 && Pc > toCents(bud) && <div className="note warn"><span>⚠</span><span>{t('Ціна вища за бюджет замовника на ' + fmt(Pc - toCents(bud)) + '. Підготуйте розмову про збільшення бюджету.')}</span></div>}
      <div className="btn-row"><button className="btn primary" type="button" disabled={!gate || busy} onClick={() => void run('send', 'Кошторис позначено надісланим')}>{t('Позначити: надіслано v' + (st === 'rejected' ? S.version.n + 1 : S.version.n))}</button>
        <span className="msg" style={{ margin: 0 }}>{gate ? t('Ціна фіксується в цій версії.') : t('Не вистачає: ') + missing.map(t).join(', ') + '.'}</span></div>
    </>}
    {st === 'sent' && <><div className="note"><span>✉</span><span>{t("Чекаємо рішення замовника. Коли відповість — позначте тут.")}</span></div>
      <div className="btn-row"><button className="btn primary" type="button" disabled={busy} onClick={() => void run('approve', 'Позначено: замовник погодив')}>{t("Замовник погодив")}</button>
        <button className="btn" type="button" disabled={busy} onClick={() => void run('reject', 'Позначено: замовник відхилив')}>{t("Відхилив")}</button>
        <button className="btn link" type="button" disabled={busy} onClick={() => void run('reopen', 'Відкрито нову версію для правок')}>{t("Нова версія")}</button></div></>}
    {st === 'approved' && <><div className="note ok"><span>✓</span><span>{t('Погоджено. Ціна договору зафіксована: ' + fmt(Pc) + '.')}</span></div>
      {!S.started && <div className="btn-row"><button className="btn link" type="button" disabled={busy || hasInvoices} title={hasInvoices ? t('Спершу скасуйте виставлені рахунки.') : undefined} onClick={() => void run('reopen', 'Відкрито нову версію для правок')}>{t("Змінити ціну (нова версія)")}</button></div>}</>}
  </section>
}

export function StartCard({ language, S, busy, finished, run }: { language: 'ua' | 'cz'; S: ObjectState; R: Readiness; busy: boolean; finished: boolean; run: Run }) {
  const t = useT(language)
  const p = S.project
  return <section className="card" id="sec-start" data-component="StartWorkCard"><div className="card-h"><h2>{t("Роботи")}</h2><span className="meta">{t(finished ? 'завершено' : S.started ? 'в роботі' : 'не почато')}</span></div>
    <div className="kv"><div>{t("Початок")}</div><div>{fmtDate(p.start) || '—'}</div><div>{t("Завершення")}</div><div>{fmtDate(p.end) || '—'}</div></div>
    <div className="btn-row">{!S.started && <button className="btn primary" type="button" disabled={busy || !S.approved} onClick={() => void run('start', 'Роботи почато')}>{t("Почати роботу")}</button>}
      {S.started && !finished && <button className="btn primary" type="button" disabled={busy} onClick={() => void run('finish', 'Роботи завершено')}>{t("Роботи завершено")}</button>}
      {!S.approved && <span className="msg" style={{ margin: 0 }}>{t("Спершу замовник має погодити кошторис.")}</span>}</div>
  </section>
}

const KIND_UA: Record<InvoiceKind, string> = { advance: 'Аванс', progress: 'Проміжний', final: 'Фінальний' }

export function InvoicesCard({ language, S, lc, contractCents, showToast, client, tenantId }: { language: 'ua' | 'cz'; S: ObjectState; lc: ReturnType<typeof useLifecycle>; contractCents: number; showToast: (text: string) => void; client: ReturnType<typeof createClient>; tenantId: string }) {
  const t = useT(language)
  const [kind, setKind] = useState<InvoiceKind>('advance')
  const [amount, setAmount] = useState('')
  const [due, setDue] = useState('14')
  const [paidOn, setPaidOn] = useState<Record<string, string>>({})
  const [needCompany, setNeedCompany] = useState(false)
  if (!S.approved) return <section className="card" id="sec-invoices" data-component="InvoicesCard"><div className="card-h"><h2>{t("Рахунки й гроші")}</h2></div><div className="empty">{t("Рахунки відкриються після погодження кошторису.")}</div></section>
  const T = invoiceTotals(lc.invoices, contractCents), today = new Date().toISOString().slice(0, 10)
  const amountCents = kind === 'final' ? T.left : toCents(num(amount))
  const valid = T.left > 0 && !T.hasFinal && amountCents > 0 && amountCents <= T.left && Number(due) >= 0 && Number(due) <= 90
  async function issue() {
    try { const inv = await lc.issue(kind, kind === 'final' ? null : amountCents, '', Number(due)); setAmount(''); setNeedCompany(false); showToast('Виставлено ' + inv.number + ' на ' + fmt(inv.amount_cents)) }
    catch (error) { const text = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : ''; if (text.includes('company_profile_incomplete')) { setNeedCompany(true); window.setTimeout(() => document.getElementById('inv-company')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50) } else showToast(lifecycleError(error)) }
  }
  async function mark(inv: Invoice, action: 'paid' | 'unpaid' | 'cancel') {
    try { await lc.setInvoice(inv.id, action, action === 'paid' ? (paidOn[inv.id] || today) : null); showToast(action === 'paid' ? inv.number + ': оплачено' : action === 'cancel' ? inv.number + ' скасовано' : inv.number + ': знову очікує оплату') } catch (error) { showToast(lifecycleError(error)) }
  }
  function pdf(inv: Invoice) {
    if (invoiceDocKind(inv) === 'blocked') { showToast('Ви платник ПДВ (або статус не вказано): податкову фактуру зі ставкою ПДВ узгодьте з бухгалтером. Аванс друкується як «Výzva k platbě».'); return }
    try { printInvoice(inv) } catch { showToast('Не вдалося відкрити друк. Дозвольте спливні вікна й спробуйте ще раз.') }
  }
  const presets = [[30, 'Аванс 30 %'], [40, 'Аванс 40 %'], [50, '50 %']] as const
  return <section className="card" id="sec-invoices" data-component="InvoicesCard"><div className="card-h"><h2>{t("Рахунки й гроші")}</h2><span className="meta">{t('договір ' + fmt(contractCents))}</span></div>
    <div className="tiles3"><div className="tile ok"><small>{t("Отримано")}</small><b className="num">{fmt(T.paid)}</b></div><div className={'tile ' + (T.overdue.length ? 'bad' : '')}><small>{t("Очікуємо")}{t(T.overdue.length ? ' · прострочено ' + T.overdue.length : '')}</small><b className="num">{fmt(T.open)}</b></div><div className="tile"><small>{t("Ще не виставлено")}</small><b className="num">{fmt(T.left)}</b></div></div>
    {lc.invoices.length > 0 && <div className="scroll-x"><table className="inv"><thead><tr><th>№</th><th>{t("Вид")}</th><th className="r">{t("Сума")}</th><th>{t("Строк")}</th><th>{t("Стан")}</th><th></th></tr></thead><tbody>{lc.invoices.map(inv => {
      const late = inv.status === 'issued' && inv.due_on < today
      return <tr key={inv.id} className={inv.status === 'cancelled' ? 'muted' : ''}><td>{inv.number}</td><td>{t(KIND_UA[inv.kind])}</td><td className="num">{czk(inv.amount_cents)}</td><td>{czDate(inv.due_on)}</td>
        <td>{inv.status === 'paid' ? <span className="badge ok">{t('оплачено ' + czDate(inv.paid_on))}</span> : inv.status === 'cancelled' ? <span className="badge">{t("скасовано")}</span> : <span className={'badge ' + (late ? 'bad' : 'warn')}>{t(late ? 'прострочено' : 'очікує')}</span>}</td>
        <td className="inv-acts">{inv.status !== 'cancelled' && <button className="btn sm" type="button" onClick={() => pdf(inv)}>PDF</button>}
          {inv.status === 'issued' && <><input type="date" aria-label={t('Дата оплати ' + inv.number)} value={paidOn[inv.id] ?? today} min={inv.issued_on} max={today} onChange={event => { const value = event.target.value; setPaidOn(previous => ({ ...previous, [inv.id]: value })) }} /><button className="btn sm primary" type="button" disabled={lc.busy} onClick={() => void mark(inv, 'paid')}>{t("Оплачено")}</button><button className="btn link" type="button" disabled={lc.busy} onClick={() => void mark(inv, 'cancel')}>{t("Скасувати")}</button></>}
          {inv.status === 'paid' && <button className="btn link" type="button" disabled={lc.busy} onClick={() => void mark(inv, 'unpaid')}>{t("Не оплачено")}</button>}</td></tr>
    })}</tbody></table></div>}
    {T.left > 0 && !T.hasFinal ? <div className="inv-new"><div className="seg" role="radiogroup" aria-label={t("Вид рахунку")}>{(['advance', 'progress', 'final'] as InvoiceKind[]).map(k => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{t(KIND_UA[k])}</button>)}</div>
      {kind !== 'final' ? <div className="field"><label htmlFor="f-inv-amount">{t("Сума, Kč")}</label><input id="f-inv-amount" className="num" inputMode="decimal" value={amount} placeholder="0" onChange={event => setAmount(event.target.value)} />
        <div className="chips">{presets.map(([p, label]) => <button key={p} type="button" className="btn sm" onClick={() => setAmount(String(Math.min(T.left, Math.round(contractCents * p / 100)) / 100))}>{t(label)}</button>)}</div></div>
        : <><div className="msg">{t("Фінальний рахунок = весь невиставлений залишок: ")}<b>{fmt(T.left)}</b>.</div><div className="msg">{t("Перед фінальним рахунком підпишіть із замовником протокол здачі — розділ «Приймання та акти». Так зафіксовано, що роботи прийнято.")}</div></>}
      <div className="field"><label htmlFor="f-inv-due">{t("Строк оплати, днів")}</label><input id="f-inv-due" inputMode="numeric" value={due} onChange={event => setDue(event.target.value.replace(/\D/g, ''))} /></div>
      {amountCents > T.left && <div className="msg bad">{t('Більше за залишок ' + fmt(T.left) + '.')}</div>}
      <div className="btn-row"><button className="btn primary" type="button" disabled={!valid || lc.busy} onClick={() => void issue()}>{t('Виставити ' + (kind === 'final' ? 'фінальний' : '') + ' рахунок ' + (amountCents > 0 ? fmt(amountCents) : ''))}</button></div></div>
      : <div className="note ok"><span>✓</span><span>{t("Уся сума договору виставлена.")}</span></div>}
    {lc.status === 'error' && <div className="msg bad" role="alert">{t("Не вдалося завантажити рахунки. Оновіть сторінку.")}</div>}
    {needCompany && <div className="inv-company" id="inv-company" role="region" aria-label={t('Реквізити вашої фірми')}>
      <div className="msg warn"><b>{t('Ще один крок: реквізити вашої фірми.')}</b> {t('Без них рахунок не можна виставити — вони друкуються на рахунку. Обов’язкові поля позначені *. Їх можна змінити пізніше в «Кабінет власника» → «Компанія».')}</div>
      <CompanyProfileEditor client={client} tenantId={tenantId} language={language} startEditing required={INVOICE_REQUIRED} saveLabel={t('ЗБЕРЕГТИ Й ВИСТАВИТИ РАХУНОК')} onSaved={() => { setNeedCompany(false); void issue() }} />
    </div>}
    <div className="msg">{t("Номер, змінний символ і реквізити фіксуються в момент виставлення. PDF: кнопка відкриває друк → «Зберегти як PDF».")}</div>
  </section>
}
