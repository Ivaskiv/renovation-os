import type { createClient } from '@supabase/supabase-js'
import type { PlanId } from './Plans'

type Client = ReturnType<typeof createClient>
export type EffectivePlan = { plan: PlanId | null; source: 'DEVELOPER_GRANT' | 'STRIPE' | null; status: string | null; periodEnd: string | null; cancelAtPeriodEnd: boolean; activeProjects: number; activeLimit: number | null }
export type TestPayment = { id: string; plan: PlanId; amountCents: number; status: 'pending' | 'paid' | 'refunded' | 'refund_failed' | 'expired'; createdAt: string }
export type BillingError = 'over_limit' | 'developer_only' | 'price_not_configured' | 'no_customer' | 'unavailable'

const isPlan = (v: unknown): v is PlanId => v === 'START' || v === 'PRO' || v === 'BUSINESS'

export async function readEffectivePlan(client: Client, tenantId: string): Promise<EffectivePlan> {
  const rpc = client.rpc.bind(client) as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
  const { data, error } = await rpc.call(client, 'tenant_effective_plan', { p_tenant_id: tenantId })
  if (error || !Array.isArray(data) || data.length !== 1) throw new Error('plan_unavailable')
  const r = data[0] as Record<string, unknown>
  return {
    plan: isPlan(r.plan_code) ? r.plan_code : null,
    source: r.source === 'DEVELOPER_GRANT' || r.source === 'STRIPE' ? r.source : null,
    status: typeof r.status === 'string' ? r.status : null,
    periodEnd: typeof r.current_period_end === 'string' ? r.current_period_end : null,
    cancelAtPeriodEnd: r.cancel_at_period_end === true,
    activeProjects: Number(r.active_projects) || 0,
    activeLimit: typeof r.active_limit === 'number' ? r.active_limit : null,
  }
}

export async function readTestPayments(client: Client, tenantId: string): Promise<TestPayment[]> {
  const { data, error } = await client.from('billing_test_payments').select('id,plan_code,amount_cents,status,created_at').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(5)
  if (error || !Array.isArray(data)) throw new Error('test_payments_unavailable')
  return (data as Record<string, unknown>[]).filter(r => isPlan(r.plan_code)).map(r => ({ id: String(r.id), plan: r.plan_code as PlanId, amountCents: Number(r.amount_cents), status: r.status as TestPayment['status'], createdAt: String(r.created_at) }))
}

/* Returns the Stripe page to open, or { changed } when a live subscription switched plan in place. */
export async function startCheckout(client: Client, tenantId: string, plan: PlanId, test: boolean): Promise<{ url?: string; changed?: boolean; error?: BillingError }> {
  const { data, error } = await client.functions.invoke('billing/checkout', { body: { tenantId, plan, test } })
  if (!error && data && typeof data.url === 'string' && data.url.startsWith('https://checkout.stripe.com/')) return { url: data.url }
  if (!error && data?.changed === true) return { changed: true }
  return { error: await errorCode(error) }
}

export async function openPortal(client: Client, tenantId: string): Promise<{ url?: string; error?: BillingError }> {
  const { data, error } = await client.functions.invoke('billing/portal', { body: { tenantId } })
  if (!error && data && typeof data.url === 'string' && data.url.startsWith('https://billing.stripe.com/')) return { url: data.url }
  return { error: await errorCode(error) }
}

async function errorCode(error: unknown): Promise<BillingError> {
  try {
    const body = await (error as { context?: Response })?.context?.json?.()
    if (body && ['over_limit', 'developer_only', 'price_not_configured', 'no_customer'].includes(body.error)) return body.error
  } catch { /* fall through */ }
  return 'unavailable'
}

/* ?billing=return|test-return|cancel|portal after Stripe; removed from the address bar once read. */
export function takeBillingReturn(): string | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search), state = params.get('billing')
  if (!state) return null
  params.delete('billing')
  const query = params.toString()
  window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash)
  return ['return', 'test-return', 'cancel', 'portal'].includes(state) ? state : null
}
