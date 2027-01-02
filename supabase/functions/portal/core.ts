/* P7 portal: one public endpoint for customers and workers without accounts.
   POST { action: 'login', token, digits } → { status, session?, kind? }
   POST { action: 'view', session }       → what this person may see (or { status: 'expired' })
   POST { action: 'decide', session, decision: 'approve' | 'reject', comment } → customer answers the sent estimate
   POST { action: 'sign_handover', session, handover, name, comment } → customer confirms a předávací protokol
   POST { action: 'feedback', session, kind, rating, body, page } → «Відгуки» from a customer or a worker
   POST { action: 'message', session, body } → the customer writes to the company (MSG-01)
   All checks live in the database functions (portal_login / portal_view / portal_decide / portal_sign_handover / portal_feedback, service role only);
   this layer only validates the shape of the input and never echoes secrets. */

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json', 'Referrer-Policy': 'no-referrer' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors })
const hex = (v: unknown, len: number) => typeof v === 'string' && v.length === len && /^[0-9a-f]+$/.test(v)
const uuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const text = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : ''

/* I18N-02: AI translation of leftover words for a person with a valid portal session */
export type Translate = (texts: string[], to: 'cz' | 'ua') => Promise<Record<string, string>>

export function createPortalHandler(rpc: Rpc, translate?: Translate) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return json(405, { status: 'invalid' })
    let body: Record<string, unknown>
    try { const raw = await req.text(); if (raw.length > 16000) return json(413, { status: 'invalid' }); body = JSON.parse(raw) } catch { return json(400, { status: 'invalid' }) }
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
      if (body.action === 'sign_handover') {
        if (!uuid(body.handover)) return json(200, { status: 'invalid' })
        return json(200, await rpc('portal_sign_handover', { p_session: body.session, p_handover: body.handover, p_name: text(body.name, 160), p_comment: text(body.comment, 300) }))
      }
      if (body.action === 'feedback') {
        if (body.kind !== 'idea' && body.kind !== 'bug' && body.kind !== 'praise') return json(200, { status: 'invalid' })
        const rating = typeof body.rating === 'number' && Number.isInteger(body.rating) && body.rating >= 1 && body.rating <= 5 ? body.rating : null
        return json(200, await rpc('portal_feedback', { p_session: body.session, p_kind: body.kind, p_rating: rating, p_body: text(body.body, 2000), p_page: text(body.page, 40) }))
      }
      if (body.action === 'message') {
        const msg = text(body.body, 2000).trim()
        if (!msg) return json(200, { status: 'invalid' })
        return json(200, await rpc('portal_message', { p_session: body.session, p_body: msg }))
      }
      /* ADD-APPROVE: the customer approves or rejects extra work (Vícepráce D…) */
      if (body.action === 'addendum') {
        const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null
        if (!id || typeof body.approve !== 'boolean') return json(200, { status: 'invalid' })
        return json(200, await rpc('portal_addendum_decide', { p_session: body.session, p_addendum: id, p_approve: body.approve, p_comment: text(body.comment, 1000) }))
      }
      /* SUB-INVOICE-PDF: the subcontractor signs his invoice (and fills IČO / address / account once) */
      if (body.action === 'sc_sign') {
        const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null
        if (!id) return json(200, { status: 'invalid' })
        return json(200, await rpc('portal_sc_sign', { p_session: body.session, p_invoice: id, p_ico: text(body.ico, 8), p_address: text(body.address, 200), p_bank: text(body.bank, 60) }))
      }
      if (body.action === 'translate') {
        const texts = Array.isArray(body.texts) ? [...new Set(body.texts.filter((t): t is string => typeof t === 'string' && t.trim().length > 1 && t.length <= 200).map(t => t.trim()))].slice(0, 50) : []
        if (!texts.length || !translate) return json(200, { translations: {} })
        const ok = await rpc('portal_session_ok', { p_session: body.session })
        if (ok !== true) return json(200, { status: 'expired' })
        return json(200, { translations: await translate(texts, body.to === 'ua' ? 'ua' : 'cz') })
      }
      /* SHIFT-01: the subcontractor asks to move a deadline */
      if (body.action === 'sc_shift') {
        const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null
        const due = typeof body.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.due) ? body.due : null
        if (!id || !due) return json(200, { status: 'invalid' })
        return json(200, await rpc('portal_sc_shift', { p_session: body.session, p_milestone: id, p_due: due, p_reason: text(body.reason, 300) }))
      }
      /* SUB-CABINET-02: the subcontractor acts from his page — same checked RPCs as the bot */
      if (body.action === 'sc') {
        const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null
        if (!id || (body.kind !== 'ready' && body.kind !== 'extra' && body.kind !== 'invoice')) return json(200, { status: 'invalid' })
        const cents = typeof body.amount_cents === 'number' && Number.isInteger(body.amount_cents) && body.amount_cents > 0 && body.amount_cents < 1e10 ? body.amount_cents : null
        return json(200, await rpc('portal_sc_action', { p_session: body.session, p_action: body.kind, p_id: id, p_title: body.kind === 'extra' ? text(body.title, 200) : body.kind === 'invoice' ? text(body.title, 40) : null, p_amount_cents: body.kind === 'extra' ? cents : null }))
      }
      return json(400, { status: 'invalid' })
    } catch {
      return json(500, { status: 'error' })
    }
  }
}
