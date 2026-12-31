/* MINIAPP-01: sign-in inside Telegram without a password.
   POST { initData } — the string Telegram gives the Mini App. We check Telegram's signature with the bot token
   (HMAC-SHA256, key = HMAC("WebAppData", token)), reject data older than a day, then ask the database who this is.
   Owner → a one-time magic-link token hash the app exchanges for a session; worker → a portal session; else 'none'.
   Secrets never leave the function; errors say nothing about why. */
export type Identity = { kind: 'owner'; user_id: string } | { kind: 'worker'; session: string } | { kind: 'pending' | 'rejected'; company: string } | { kind: 'none' }
/* TG-SIGNUP: optional actions — 'register' (new company from Telegram, active at once — SIGNUP-02) and 'link' (an owner who
   just signed in with a password links this Telegram). Without them the function only answers «who is this». */
export type SignupDeps = {
  account: (tgUser: number) => Promise<string | null>
  createUser: (tgUser: number, firstName: string) => Promise<string>
  register: (tgUser: number, userId: string, company: string, firstName: string, lang: 'ua' | 'cz') => Promise<{ status: string; company?: string }>
  userFromToken: (jwt: string) => Promise<string | null>
  linkOwner: (tgUser: number, userId: string) => Promise<{ status: string }>
}
export type Deps = { botToken: string; identity: (tgUser: number) => Promise<Identity>; ownerToken: (userId: string) => Promise<string | null>; now?: () => number; signup?: SignupDeps }

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors })
const enc = new TextEncoder()
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return crypto.subtle.sign('HMAC', k, enc.encode(data))
}
function same(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0 }

/* The Telegram user's first name and language from (already verified) initData. */
export function initUser(initData: string): { first: string; lang: 'ua' | 'cz' } {
  try { const u = JSON.parse(new URLSearchParams(initData).get('user') ?? 'null'); return { first: typeof u?.first_name === 'string' ? u.first_name.slice(0, 64) : '', lang: /^(cs|sk)/i.test(String(u?.language_code ?? '')) ? 'cz' : 'ua' } }
  catch { return { first: '', lang: 'ua' } }
}

/* The Telegram user id if initData is genuine and fresh, else null. */
export async function verifyInitData(initData: string, botToken: string, nowSec: number, maxAgeSec = 86400): Promise<number | null> {
  if (!botToken || typeof initData !== 'string' || initData.length > 4096) return null
  const params = new URLSearchParams(initData), hash = params.get('hash') ?? ''
  if (!/^[0-9a-f]{64}$/.test(hash)) return null
  params.delete('hash')
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n')
  const secret = await hmac(enc.encode('WebAppData'), botToken)
  if (!same(hex(await hmac(secret, check)), hash)) return null
  const at = Number(params.get('auth_date'))
  if (!Number.isFinite(at) || at > nowSec + 60 || nowSec - at > maxAgeSec) return null
  try { const user = JSON.parse(params.get('user') ?? 'null'); return Number.isSafeInteger(user?.id) && user.id > 0 ? user.id : null } catch { return null }
}

export function createMiniAppAuth(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return json(405, { kind: 'none' })
    let body: { initData?: unknown; action?: unknown; company?: unknown }
    try { const raw = await req.text(); if (raw.length > 5000) return json(413, { kind: 'none' }); body = JSON.parse(raw) } catch { return json(400, { kind: 'none' }) }
    try {
      const user = await verifyInitData(String(body?.initData ?? ''), deps.botToken, Math.floor((deps.now?.() ?? Date.now()) / 1000))
      if (!user) return json(401, { kind: 'none' })
      const initData = String(body?.initData ?? '')
      if (body?.action === 'register' && deps.signup) {
        const company = typeof body.company === 'string' ? body.company.trim() : ''
        if (company.length < 2 || company.length > 160) return json(400, { kind: 'none', status: 'bad_name' })
        const { first, lang } = initUser(initData)
        const now = await deps.identity(user)
        if (now.kind !== 'none') return json(200, now.kind === 'owner' ? { kind: 'none', status: 'member' } : now.kind === 'worker' ? { kind: 'none', status: 'worker' } : now)
        const userId = (await deps.signup.account(user)) ?? await deps.signup.createUser(user, first)
        const r = await deps.signup.register(user, userId, company, first, lang)
        /* SIGNUP-02: the company is active at once — sign the owner straight in. */
        if (r.status === 'approved') { const who = await deps.identity(user); const token = who.kind === 'owner' ? await deps.ownerToken(who.user_id) : null; if (token) return json(200, { kind: 'owner', token_hash: token }) }
        return json(200, r.status === 'pending' || r.status === 'rejected' ? { kind: r.status, company: r.company ?? company } : { kind: 'none', status: r.status })
      }
      if (body?.action === 'link' && deps.signup) {
        const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
        const userId = jwt ? await deps.signup.userFromToken(jwt) : null
        if (!userId) return json(401, { kind: 'none', status: 'unauthorized' })
        return json(200, { kind: 'none', ...(await deps.signup.linkOwner(user, userId)) })
      }
      const who = await deps.identity(user)
      if (who.kind === 'owner') { const token = await deps.ownerToken(who.user_id); return json(200, token ? { kind: 'owner', token_hash: token } : { kind: 'none' }) }
      if (who.kind === 'worker') return json(200, { kind: 'worker', session: who.session })
      if (who.kind === 'pending' || who.kind === 'rejected') return json(200, { kind: who.kind, company: who.company })
      return json(200, { kind: 'none' })
    } catch { return json(500, { kind: 'none' }) }
  }
}
