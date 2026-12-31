/* Lifecycle + invoices of one object (LIFECYCLE-01). The state machine lives in the database
   (set_project_lifecycle, create_project_invoice, set_project_invoice_status); this hook only reads and calls it. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'

export type EstimateStatus = 'draft' | 'sent' | 'approved' | 'rejected'
export type WorkStatus = 'not_started' | 'in_progress' | 'finished'
export type Lifecycle = {
  estimate_version: number; estimate_status: EstimateStatus; estimate_sent_at: string | null; estimate_approved_at: string | null
  work_status: WorkStatus; work_started_at: string | null; work_finished_at: string | null; lifecycle_revision: number
  approved_contract_cents: number | null
}
export type InvoiceKind = 'advance' | 'progress' | 'final'
export type Party = Record<string, string | null>
export type Invoice = {
  id: string; number: string; kind: InvoiceKind; title: string; amount_cents: number; issued_on: string; due_on: string
  paid_on: string | null; status: 'issued' | 'paid' | 'cancelled'; variable_symbol: string
  snapshot: { supplier: Party; customer: Party; project: Party & { estimate_version?: number | null }; contract_cents: number; invoiced_before_cents: number; period_month?: string | null }
}
export type LifecycleAction = 'send' | 'approve' | 'reject' | 'reopen' | 'start' | 'finish'

export const EMPTY_LIFECYCLE: Lifecycle = {
  estimate_version: 1, estimate_status: 'draft', estimate_sent_at: null, estimate_approved_at: null,
  work_status: 'not_started', work_started_at: null, work_finished_at: null, lifecycle_revision: 0, approved_contract_cents: null,
}
const LIFECYCLE_COLUMNS = 'estimate_version,estimate_status,estimate_sent_at,estimate_approved_at,work_status,work_started_at,work_finished_at,lifecycle_revision,approved_contract_cents'
const INVOICE_COLUMNS = 'id,number,kind,title,amount_cents,issued_on,due_on,paid_on,status,variable_symbol,snapshot'

/* Database error codes → short Ukrainian messages for the owner. */
export function lifecycleError(error: unknown): string {
  const text = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : ''
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : ''
  if (code === '40001' || text.includes('conflict')) return 'Стан об\'єкта змінився в іншому вікні. Оновіть сторінку.'
  if (text.includes('price_required')) return 'Спершу вкажіть і збережіть договірну ціну.'
  if (text.includes('invoices_exist')) return 'Є виставлені рахунки: спершу скасуйте їх.'
  if (text.includes('not_approved')) return 'Рахунок можна виставити лише після погодження кошторису.'
  if (text.includes('company_profile_incomplete')) return 'Заповніть реквізити компанії (назва, IČO, рахунок) у профілі компанії.'
  if (text.includes('amount_exceeds_contract')) return 'Сума перевищує невиставлений залишок договору.'
  if (text.includes('final_exists')) return 'Конечна фактура вже виставлена.'
  if (text.includes('invalid_paid_on')) return 'Дата оплати не може бути раніше виставлення або в майбутньому.'
  if (text.includes('invalid_transition')) return 'Цю дію зараз виконати не можна. Оновіть сторінку.'
  return 'Не вдалося виконати дію. Спробуйте ще раз.'
}

/* Money left to invoice and what has been received (cents). Cancelled invoices do not count. */
export function invoiceTotals(invoices: Invoice[], contractCents: number) {
  const live = invoices.filter(i => i.status !== 'cancelled')
  const invoiced = live.reduce((s, i) => s + i.amount_cents, 0)
  const paid = live.filter(i => i.status === 'paid').reduce((s, i) => s + i.amount_cents, 0)
  const today = new Date().toISOString().slice(0, 10)
  const overdue = live.filter(i => i.status === 'issued' && i.due_on < today)
  return { invoiced, paid, open: invoiced - paid, left: Math.max(0, contractCents - invoiced), overdue, hasFinal: live.some(i => i.kind === 'final') }
}

/* Domain view used by readiness/next action: one slot per live invoice, plus a 'draft' slot while money is left to invoice. */
export function invoiceSlots(invoices: Invoice[], contractCents: number): ('draft' | 'issued' | 'paid')[] {
  const slots: ('draft' | 'issued' | 'paid')[] = invoices.filter(i => i.status !== 'cancelled').map(i => i.status === 'paid' ? 'paid' : 'issued')
  if (invoiceTotals(invoices, contractCents).left > 0 || slots.length === 0) slots.push('draft')
  return slots
}

type RpcFn = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>

export function useLifecycle(client: ReturnType<typeof createClient>, tenantId: string, projectId: string) {
  const [lifecycle, setLifecycle] = useState<Lifecycle>(EMPTY_LIFECYCLE)
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    const [p, i] = await Promise.all([
      client.from('projects').select(LIFECYCLE_COLUMNS).eq('tenant_id', tenantId).eq('id', projectId).maybeSingle(),
      client.from('project_invoices').select(INVOICE_COLUMNS).eq('tenant_id', tenantId).eq('project_id', projectId).order('issued_on').order('number'),
    ])
    if (p.error || i.error || !p.data) throw p.error ?? i.error ?? new Error('Project unavailable')
    setLifecycle({ ...EMPTY_LIFECYCLE, ...(p.data as unknown as Lifecycle) })
    setInvoices((i.data ?? []) as unknown as Invoice[])
  }, [client, tenantId, projectId])

  useEffect(() => {
    let live = true
    reload().then(() => { if (live) setStatus('ready') }, () => { if (live) setStatus('error') })
    return () => { live = false }
  }, [reload])

  const rpc = useCallback<RpcFn>((fn, args) => (client.rpc.bind(client) as unknown as (this: unknown, f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>).call(client, fn, args), [client])

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusy(true)
    try { const result = await fn(); await reload(); return result } finally { setBusy(false) }
  }, [reload])

  const act = useCallback((action: LifecycleAction) => run(async () => {
    const { error } = await rpc('set_project_lifecycle', { p_tenant_id: tenantId, p_project_id: projectId, p_action: action, p_expected_revision: lifecycle.lifecycle_revision })
    if (error) throw error
  }), [rpc, tenantId, projectId, lifecycle.lifecycle_revision, run])

  const issue = useCallback((kind: InvoiceKind, amountCents: number | null, title: string, dueDays: number) => run(async () => {
    const { data, error } = await rpc('create_project_invoice', { p_tenant_id: tenantId, p_project_id: projectId, p_kind: kind, p_amount_cents: amountCents, p_title: title, p_due_days: dueDays })
    if (error) throw error
    return data as unknown as Invoice
  }), [rpc, tenantId, projectId, run])

  const setInvoice = useCallback((id: string, action: 'paid' | 'unpaid' | 'cancel', paidOn: string | null) => run(async () => {
    const { error } = await rpc('set_project_invoice_status', { p_tenant_id: tenantId, p_invoice_id: id, p_action: action, p_paid_on: paidOn })
    if (error) throw error
  }), [rpc, tenantId, run])

  return { lifecycle, invoices, status, busy, act, issue, setInvoice, reload }
}
