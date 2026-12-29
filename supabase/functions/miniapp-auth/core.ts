/* MINIAPP-01: sign-in inside Telegram without a password.
   POST { initData } — the string Telegram gives the Mini App. We check Telegram's signature with the bot token
   (HMAC-SHA256, key = HMAC("WebAppData", token)), reject data older than a day, then ask the database who this is.
   Owner → a one-time magic-link token hash the app exchanges for a session; worker → a portal session; else 'none'.
   Secrets never leave the function; errors say nothing about why. */
export type Identity = { kind: 'owner'; user_id: string } | { kind: 'worker'; session: string } | { kind: 'none' }
export type Deps = { botToken: string; identity: (tgUser: number) => Promise<Identity>; ownerToken: (userId: string) => Promise<string | null>; now?: () => number }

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
    let body: { initData?: unknown }
    try { const raw = await req.text(); if (raw.length > 5000) return json(413, { kind: 'none' }); body = JSON.parse(raw) } catch { return json(400, { kind: 'none' }) }
    try {
      const user = await verifyInitData(String(body?.initData ?? ''), deps.botToken, Math.floor((deps.now?.() ?? Date.now()) / 1000))
      if (!user) return json(401, { kind: 'none' })
      const who = await deps.identity(user)
      if (who.kind === 'owner') { const token = await deps.ownerToken(who.user_id); return json(200, token ? { kind: 'owner', token_hash: token } : { kind: 'none' }) }
      if (who.kind === 'worker') return json(200, { kind: 'worker', session: who.session })
      return json(200, { kind: 'none' })
    } catch { return json(500, { kind: 'none' }) }
  }
}
