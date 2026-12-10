import type { createClient } from '@supabase/supabase-js'
export async function verifiedUserId(client: ReturnType<typeof createClient>): Promise<string> {
  const { data, error } = await client.auth.getUser()
  if (error || !data.user) throw new Error('Authentication unavailable')
  return data.user.id
}
