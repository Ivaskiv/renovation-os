import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { createBillingHandler, type Plan } from './core.ts'

/* Secrets (set by the owner in Supabase → Edge Functions → Secrets, never in the repo):
   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_START, STRIPE_PRICE_PRO, STRIPE_PRICE_BUSINESS, BILLING_APP_URL */
const url = Deno.env.get('SUPABASE_URL') ?? ''
const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const stripeKey = Deno.env.get('STRIPE_SECRET_KEY') ?? ''
const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
const userClient = (token: string) => createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
const must = <T,>(r: { data: T; error: unknown }, what: string): T => { if (r.error) throw new Error(what); return r.data }

Deno.serve(createBillingHandler({
  webhookSecret: Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '',
  appUrl: Deno.env.get('BILLING_APP_URL') ?? '',
  prices: { START: Deno.env.get('STRIPE_PRICE_START') || undefined, PRO: Deno.env.get('STRIPE_PRICE_PRO') || undefined, BUSINESS: Deno.env.get('STRIPE_PRICE_BUSINESS') || undefined },
}, {
  async authenticate(token) {
    const { data, error } = await userClient(token).auth.getUser(token)
    return error ? null : data.user?.id ?? null
  },
  async isOwner(token, tenantId) {
    // Runs as the user: tenant_members RLS shows only the caller's own memberships.
    const { data: u } = await userClient(token).auth.getUser(token)
    const rows = must(await userClient(token).from('tenant_members').select('role').eq('tenant_id', tenantId).eq('user_id', u.user?.id ?? '').eq('role', 'OWNER'), 'members')
    return Array.isArray(rows) && rows.length === 1
  },
  async isDeveloper(tenantId, userId) { return must(await db.rpc('billing_is_developer', { p_tenant_id: tenantId, p_user_id: userId }), 'developer') === true },
  async activeProjects(tenantId) {
    const { count, error } = await db.from('projects').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('work_status', 'in_progress')
    if (error) throw new Error('projects'); return count ?? 0
  },
  async readSubscription(tenantId) {
    const row = must(await db.from('tenant_subscriptions').select('stripe_customer_id,stripe_subscription_id,status').eq('tenant_id', tenantId).maybeSingle(), 'subscription')
    return row ? { customer: row.stripe_customer_id, subscription: row.stripe_subscription_id, status: row.status } : null
  },
  async saveCustomer(tenantId, customer) {
    must(await db.from('tenant_subscriptions').upsert({ tenant_id: tenantId, stripe_customer_id: customer }, { onConflict: 'tenant_id', ignoreDuplicates: false }), 'customer')
  },
  async applySubscription(s) {
    return must(await db.rpc('billing_apply_subscription', { p_tenant_id: s.tenantId, p_customer: s.customer, p_subscription: s.subscription, p_plan: s.plan as Plan | null, p_status: s.status, p_period_end: s.periodEnd, p_cancel: s.cancel, p_event_at: s.eventAt }), 'apply') === true
  },
  async createTestPayment(p) {
    must(await db.from('billing_test_payments').insert({ tenant_id: p.tenantId, user_id: p.userId, plan_code: p.plan, amount_cents: p.amount, checkout_session_id: p.session }), 'test_payment')
  },
  async updateTestPayment(session, patch) {
    const row: Record<string, unknown> = { status: patch.status, updated_at: new Date().toISOString() }
    if (patch.paymentIntent !== undefined) row.payment_intent_id = patch.paymentIntent
    if (patch.refund !== undefined) row.refund_id = patch.refund
    must(await db.from('billing_test_payments').update(row).eq('checkout_session_id', session), 'test_payment')
  },
  async seenEvent(id) { return !!must(await db.from('billing_events').select('stripe_event_id').eq('stripe_event_id', id).maybeSingle(), 'events') },
  async recordEvent(id, type, tenantId) {
    must(await db.from('billing_events').upsert({ stripe_event_id: id, type, tenant_id: tenantId }, { onConflict: 'stripe_event_id', ignoreDuplicates: true }), 'events')
  },
  async stripe(method, path, params, idempotencyKey) {
    if (!stripeKey) throw new Error('stripe_not_configured')
    const headers: Record<string, string> = { Authorization: `Bearer ${stripeKey}`, 'Content-Type': 'application/x-www-form-urlencoded' }
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
    const response = await fetch(`https://api.stripe.com${path}`, { method, headers, body: method === 'POST' ? new URLSearchParams(params ?? {}).toString() : undefined })
    const body = await response.json()
    if (!response.ok) throw new Error('stripe_error')
    return body
  },
}))
