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
  signup: {
    async account(tgUser) {
      const { data, error } = await db.rpc('miniapp_account', { p_tg_user: tgUser })
      if (error) throw new Error('account')
      return typeof data === 'string' ? data : null
    },
    /* A passwordless account for this Telegram user; the address is never mailed (it ends in .invalid). */
    async createUser(tgUser, firstName) {
      const { data, error } = await db.auth.admin.createUser({ email: `telegram-${tgUser}@users.renovation-os.invalid`, email_confirm: true, user_metadata: { telegram_id: tgUser, first_name: firstName } })
      if (error || !data.user) throw new Error('create_user')
      return data.user.id
    },
    async register(tgUser, userId, company, firstName, lang) {
      const { data, error } = await db.rpc('miniapp_register', { p_tg_user: tgUser, p_user: userId, p_company: company, p_first: firstName, p_lang: lang })
      if (error) throw new Error('register')
      return data as { status: string; company?: string }
    },
    async userFromToken(jwt) {
      const { data, error } = await db.auth.getUser(jwt)
      return error ? null : data.user?.id ?? null
    },
    async linkOwner(tgUser, userId) {
      const { data, error } = await db.rpc('miniapp_link_owner', { p_tg_user: tgUser, p_user: userId })
      if (error) throw new Error('link')
      return data as { status: string }
    },
  },
  async ownerToken(userId) {
    const { data: u, error } = await db.auth.admin.getUserById(userId)
    if (error || !u.user?.email) return null
    const { data, error: e2 } = await db.auth.admin.generateLink({ type: 'magiclink', email: u.user.email })
    return e2 ? null : data.properties?.hashed_token ?? null
  },
}))
