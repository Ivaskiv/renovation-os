/* Create or find the ДЕМО company (create_demo_workspace is idempotent: a second call returns the same object). */
import type { createClient } from '@supabase/supabase-js'
import { demoPayload } from '../../domain/demoWorkspace'

export async function ensureDemo(client: ReturnType<typeof createClient>, tenantId: string, today: string): Promise<string | null> {
  const { data, error } = await client.rpc('create_demo_workspace' as never, { p_tenant_id: tenantId, p_payload: demoPayload(today) } as never)
  return error || !data ? null : String(data)
}
