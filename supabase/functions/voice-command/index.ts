import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { createAi } from '../_shared/ai.ts'
import { createVoiceHandler } from './core.ts'

const url = Deno.env.get('SUPABASE_URL') ?? '', anon = Deno.env.get('SUPABASE_ANON_KEY') ?? ''

Deno.serve(createVoiceHandler({
  async isOwner(token, tenantId) {
    // Runs as the caller: tenant_members RLS shows only their own memberships.
    const user = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
    const { data: u, error } = await user.auth.getUser(token)
    if (error || !u.user) return false
    const { data } = await user.from('tenant_members').select('role').eq('tenant_id', tenantId).eq('user_id', u.user.id).eq('role', 'OWNER')
    return Array.isArray(data) && data.length === 1
  },
  ai: createAi(k => Deno.env.get(k)),
}))
