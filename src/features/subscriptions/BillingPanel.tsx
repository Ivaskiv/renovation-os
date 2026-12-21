import { useCallback, useEffect, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language } from '../estimates'
import type { PlanId } from './Plans'
import { openPortal, readEffectivePlan, readTestPayments, startCheckout, type BillingError, type EffectivePlan, type TestPayment } from './billing'

type Props = { client: ReturnType<typeof createClient>; tenantId: string; language: Language; selected: PlanId | null; developer: boolean; returned: string | null }
const LIMIT: Record<PlanId, number | null> = { START: 1, PRO: 10, BUSINESS: null }
const date = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('cs-CZ') : ''

export function BillingPanel({ client, tenantId, language, selected, developer, returned }: Props) {
  const ua = language === 'ua'
  const [state, setState] = useState<EffectivePlan | null>(null)
  const [tests, setTests] = useState<TestPayment[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<BillingError | 'load' | null>(null)
  const [waiting, setWaiting] = useState(returned === 'return' || returned === 'test-return')
  const lock = useRef(false)

  const load = useCallback(async () => {
    try {
      const [plan, list] = await Promise.all([readEffectivePlan(client, tenantId), developer ? readTestPayments(client, tenantId) : Promise.resolve([])])
      setState(plan); setTests(list); return { plan, list }
    } catch { setError('load'); return null }
  }, [client, tenantId, developer])

  useEffect(() => { void load() }, [load])
  /* After Stripe: the redirect proves nothing. Poll until the signed webhook has written the result (max 60 s). */
  useEffect(() => {
    if (!waiting) return
    let tries = 0
    const timer = window.setInterval(() => {
      tries++
      void load().then(r => {
        const done = returned === 'test-return' ? r?.list[0] && r.list[0].status !== 'pending' && r.list[0].status !== 'paid' : r?.plan.source === 'STRIPE' && r.plan.status === 'active'
        if (done || tries >= 20) { setWaiting(false); window.clearInterval(timer) }
      })
    }, 3000)
    return () => window.clearInterval(timer)
  }, [waiting, load, returned])

  async function go(test: boolean) {
    if (!selected || lock.current) return
    lock.current = true; setBusy(true); setError(null)
    try {
      const r = await startCheckout(client, tenantId, selected, test)
      if (r.url) { window.location.assign(r.url); return }
      if (r.changed) { setWaiting(true); await load() } else setError(r.error ?? 'unavailable')
    } finally { lock.current = false; setBusy(false) }
  }
  async function portal() {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(null)
    try { const r = await openPortal(client, tenantId); if (r.url) window.location.assign(r.url); else setError(r.error ?? 'unavailable') }
    finally { lock.current = false; setBusy(false) }
  }

  const limit = selected ? LIMIT[selected] : null
  const overLimit = !!state && limit !== null && state.activeProjects > limit
  const stripe = state?.source === 'STRIPE'
  const msg: Record<BillingError | 'load', string> = ua
    ? { over_limit: `Зараз у роботі ${state?.activeProjects ?? 0} об'єктів — тариф ${selected} дозволяє ${limit}. Спершу завершіть зайві.`, developer_only: 'Тестова оплата доступна лише розробнику.', price_not_configured: 'Ціну цього тарифу ще не налаштовано в Stripe.', no_customer: 'Оплат ще не було — керувати нічим.', unavailable: 'Оплата зараз недоступна. Спробуйте пізніше.', load: 'Не вдалося прочитати стан оплати.' }
    : { over_limit: `Nyní běží ${state?.activeProjects ?? 0} staveb — tarif ${selected} povoluje ${limit}. Nejprve dokončete nadbytečné.`, developer_only: 'Testovací platba je jen pro vývojáře.', price_not_configured: 'Cena tohoto tarifu ještě není ve Stripe nastavena.', no_customer: 'Zatím žádné platby — není co spravovat.', unavailable: 'Platba teď není dostupná. Zkuste to později.', load: 'Stav platby se nepodařilo načíst.' }
  const testLabel: Record<TestPayment['status'], string> = ua
    ? { pending: 'очікує', paid: 'оплачено, повертаємо', refunded: 'оплачено й повернуто', refund_failed: 'оплачено, повернення не вдалося — поверніть у Stripe', expired: 'не оплачено' }
    : { pending: 'čeká', paid: 'zaplaceno, vracíme', refunded: 'zaplaceno a vráceno', refund_failed: 'zaplaceno, vrácení selhalo — vraťte ve Stripe', expired: 'nezaplaceno' }

  return <div className="billing-panel">
    {state && <p className="plan-notice" role="status">
      {state.plan ? `${state.plan} · ${state.source === 'DEVELOPER_GRANT' ? (ua ? 'доступ розробника, без оплати' : 'vývojářský přístup bez platby') : state.status === 'past_due' ? (ua ? 'оплата не пройшла — оновіть картку' : 'platba neprošla — aktualizujte kartu') : (ua ? 'оплачено' : 'zaplaceno') + (state.periodEnd ? (ua ? ' до ' : ' do ') + date(state.periodEnd) : '') + (state.cancelAtPeriodEnd ? (ua ? ' · не продовжиться' : ' · neprodlouží se') : '')}` : (ua ? 'Тариф не активний' : 'Tarif není aktivní')}
      {' · '}{ua ? 'активних об\'єктів' : 'aktivních staveb'} {state.activeProjects}{state.activeLimit !== null ? ` / ${state.activeLimit}` : ''}
    </p>}
    {waiting && <p role="status">{ua ? 'Чекаємо підтвердження від Stripe… Сторінку можна не оновлювати.' : 'Čekáme na potvrzení od Stripe… Stránku není třeba obnovovat.'}</p>}
    {returned === 'cancel' && <p role="status">{ua ? 'Оплату скасовано. Нічого не списано.' : 'Platba zrušena. Nic nebylo strženo.'}</p>}
    {overLimit && <p role="alert">{msg.over_limit}</p>}
    {error && <p role="alert">{msg[error]}</p>}
    <div className="billing-actions">
      {!developer && <button type="button" className="new-project-button" disabled={!selected || busy || overLimit || (stripe && state?.plan === selected)} onClick={() => void go(false)}>{busy ? '…' : stripe ? (ua ? `ЗМІНИТИ НА ${selected ?? ''}` : `ZMĚNIT NA ${selected ?? ''}`) : (ua ? 'ОПЛАТИТИ КАРТКОЮ' : 'ZAPLATIT KARTOU')}</button>}
      {developer && <button type="button" className="details-button" disabled={!selected || busy} onClick={() => void go(true)}>{ua ? `ПЕРЕВІРИТИ ОПЛАТУ ${selected ?? ''}: 15 Kč, повернеться автоматично` : `OTESTOVAT PLATBU ${selected ?? ''}: 15 Kč, automaticky se vrátí`}</button>}
      {stripe && <button type="button" className="details-button" disabled={busy} onClick={() => void portal()}>{ua ? 'КЕРУВАТИ ОПЛАТОЮ' : 'SPRAVOVAT PLATBU'}</button>}
    </div>
    {developer && tests.length > 0 && <ul className="billing-tests" aria-label={ua ? 'Тестові оплати' : 'Testovací platby'}>{tests.map(t => <li key={t.id}>{date(t.createdAt)} · {t.plan} · {(t.amountCents / 100).toLocaleString('cs-CZ')} Kč · {testLabel[t.status]}</li>)}</ul>}
  </div>
}
