import type { createClient } from '@supabase/supabase-js'
import { verifiedUserId } from '../auth/verifiedUserId'
import type { PlanId } from './Plans'

export type DeveloperSubscription = { plan: PlanId; source: string | null; status: string | null }
export async function readDeveloperSubscription(client: ReturnType<typeof createClient>, tenantId: string): Promise<DeveloperSubscription | null> {
  const result = await client.from('tenant_developer_subscriptions').select('*').eq('tenant_id', tenantId)
  if (result.error || !Array.isArray(result.data) || result.data.length > 1) throw new Error('Subscription unavailable')
  if (result.data.length === 0) return null
  const row: unknown = result.data[0]
  if (!row || typeof row !== 'object' || !('tenant_id' in row) || row.tenant_id !== tenantId || !('source' in row) || row.source !== 'DEVELOPER_GRANT' || !('plan_code' in row) || (row.plan_code !== 'START' && row.plan_code !== 'PRO' && row.plan_code !== 'BUSINESS')) throw new Error('Unknown subscription format')
  return { plan: row.plan_code, source: 'source' in row && typeof row.source === 'string' ? row.source : null, status: 'status' in row && typeof row.status === 'string' ? row.status : null }
}

export async function readDeveloperAuthorization(client: ReturnType<typeof createClient>, tenantId: string, userId: string): Promise<boolean> {
  const result = await client.from('developer_plan_authorizations').select('tenant_id,user_id,revoked_at').eq('tenant_id', tenantId).eq('user_id', userId)
  if (result.error || !Array.isArray(result.data) || result.data.length > 1) throw new Error('Authorization unavailable')
  if (!result.data.length) return false
  const row: unknown = result.data[0]
  if (!row || typeof row !== 'object' || !('tenant_id' in row) || row.tenant_id !== tenantId || !('user_id' in row) || row.user_id !== userId || !('revoked_at' in row)) throw new Error('Invalid authorization')
  return row.revoked_at === null
}
export async function activateDeveloperPlan(client: ReturnType<typeof createClient>, tenantId: string, plan: PlanId, userId: string): Promise<DeveloperSubscription> {
  if (await verifiedUserId(client) !== userId || !await readDeveloperAuthorization(client, tenantId, userId)) throw new Error('Unauthorized')
  const rpc = client.rpc.bind(client) as unknown as (name: string, params: { p_tenant_id: string; p_plan_code: PlanId }) => PromiseLike<{ data: unknown; error: unknown }>
  const result = await rpc.call(client, 'activate_developer_plan', { p_tenant_id: tenantId, p_plan_code: plan })
  const rows = result.data
  if (result.error || !Array.isArray(rows) || rows.length !== 1) throw new Error('Activation failed')
  const row: unknown = rows[0]
  if (!row || typeof row !== 'object' || !('tenant_id' in row) || row.tenant_id !== tenantId || !('plan_code' in row) || row.plan_code !== plan || !('source' in row) || row.source !== 'DEVELOPER_GRANT') throw new Error('Invalid activation')
  if (await verifiedUserId(client) !== userId) throw new Error('Session changed')
  const saved = await readDeveloperSubscription(client, tenantId)
  if (!saved || saved.plan !== plan || saved.source !== 'DEVELOPER_GRANT' || await verifiedUserId(client) !== userId) throw new Error('Subscription unconfirmed')
  return saved
}

