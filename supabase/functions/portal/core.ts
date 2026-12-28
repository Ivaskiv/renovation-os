/* P7 portal: one public endpoint for customers and workers without accounts.
   POST { action: 'login', token, digits } → { status, session?, kind? }
   POST { action: 'view', session }       → what this person may see (or { status: 'expired' })
   POST { action: 'decide', session, decision: 'approve' | 'reject', comment } → customer answers the sent estimate
   All checks live in the database functions (portal_login / portal_view / portal_decide, service role only);
   this layer only validates the shape of the input and never echoes secrets. */

export type Rpc = (fn: 'portal_login' | 'portal_view' | 'portal_decide', args: Record<string, unknown>) => Promise<unknown>

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json', 'Referrer-Policy': 'no-referrer' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors })
const hex = (v: unknown, len: number) => typeof v === 'string' && v.length === len && /^[0-9a-f]+$/.test(v)

export function createPortalHandler(rpc: Rpc) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return json(405, { status: 'invalid' })
    let body: Record<string, unknown>
    try { const raw = await req.text(); if (raw.length > 4000) return json(413, { status: 'invalid' }); body = JSON.parse(raw) } catch { return json(400, { status: 'invalid' }) }
    if (!body || typeof body !== 'object') return json(400, { status: 'invalid' })
    try {
      if (body.action === 'login') {
        if (!hex(body.token, 48)) return json(200, { status: 'invalid' })
        const digits = typeof body.digits === 'string' ? body.digits.replace(/\s/g, '') : ''
        return json(200, await rpc('portal_login', { p_token: body.token, p_digits: digits }))
      }
      if (!hex(body.session, 64)) return json(200, { status: 'expired' })
      if (body.action === 'view') return json(200, await rpc('portal_view', { p_session: body.session }))
      if (body.action === 'decide') {
        if (body.decision !== 'approve' && body.decision !== 'reject') return json(200, { status: 'invalid' })
        const comment = typeof body.comment === 'string' ? body.comment.slice(0, 1000) : ''
        return json(200, await rpc('portal_decide', { p_session: body.session, p_decision: body.decision, p_comment: comment }))
      }
      return json(400, { status: 'invalid' })
    } catch {
      return json(500, { status: 'error' })
    }
  }
}
