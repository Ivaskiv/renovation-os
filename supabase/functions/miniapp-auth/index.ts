import { createClient } from 'npm:@supabase/supabase-js@2'
import { createMiniAppAuth, type Identity } from './core.ts'

/* Public (no JWT): Telegram's signature is the proof. Service role reads the identity and makes a one-time sign-in token. */
const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })

Deno.serve(createMiniAppAuth({
  botToken: Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '',
  async identity(tgUser) {
    const { data, error } = await db.rpc('miniapp_identity', { p_tg_user: tgUser })
    if (error) throw new Error('identity')
    return data as Identity
  },
  async ownerToken(userId) {
    const { data: u, error } = await db.auth.admin.getUserById(userId)
    if (error || !u.user?.email) return null
    const { data, error: e2 } = await db.auth.admin.generateLink({ type: 'magiclink', email: u.user.email })
    return e2 ? null : data.properties?.hashed_token ?? null
  },
}))
