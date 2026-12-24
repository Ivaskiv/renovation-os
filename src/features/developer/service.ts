/* Developer access: the server alone decides (is_platform_admin); the client only asks. */
import type { createClient } from '@supabase/supabase-js'

type Client = ReturnType<typeof createClient>
type RpcClient = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> }
export const rpc = (client: Client) => client as unknown as RpcClient

export async function readIsPlatformAdmin(client: Client): Promise<boolean> {
  try { const { data, error } = await rpc(client).rpc('is_platform_admin'); return !error && data === true } catch { return false }
}

