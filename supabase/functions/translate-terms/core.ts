const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' }
const send = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: cors })
type Dependencies = {
  authorize: (token: string, tenantId: string) => Promise<'owner' | 'unauthorized' | 'forbidden'>
  configured: boolean
  generate: (terms: string[], signal: AbortSignal, to: 'cz' | 'ua') => Promise<unknown>
  save: (token: string, tenantId: string, result: Record<string, string>) => Promise<void>
  timeoutMs?: number
}

export function createHandler(deps: Dependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return send(405, 'method_not_allowed')
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1]
    if (!token) return send(401, 'unauthorized')
    let input: { tenantId?: unknown; terms?: unknown; to?: unknown }
    try {
      const reader = req.body?.getReader()
      const decoder = new TextDecoder()
      let size = 0, raw = ''
      if (reader) for (;;) {
        const part = await reader.read()
        if (part.done) break
        size += part.value.length
        if (size > 65536) { await reader.cancel(); return send(413, 'request_too_large') }
        raw += decoder.decode(part.value, { stream: true })
      }
      input = JSON.parse(raw + decoder.decode())
    } catch { return send(400, 'invalid_request') }
    if (!input || typeof input.tenantId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.tenantId) ||
      !Array.isArray(input.terms) || input.terms.length < 1 || input.terms.length > 50 ||
      input.terms.some(term => typeof term !== 'string' || !term.trim() || [...term].length > 200)) return send(400, 'invalid_request')
    const tenantId = input.tenantId, to: 'cz' | 'ua' = input.to === 'ua' ? 'ua' : 'cz'
    const terms = [...new Set((input.terms as string[]).map(term => term.trim()))]
    let access: Awaited<ReturnType<Dependencies['authorize']>>
    try { access = await deps.authorize(token, tenantId) } catch { return send(503, 'authorization_unavailable') }
    if (access !== 'owner') return send(access === 'unauthorized' ? 401 : 403, access)
    if (!deps.configured) return send(503, 'provider_not_configured')
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')) }, deps.timeoutMs ?? 20000)
      })
      const output = await Promise.race([deps.generate(terms, controller.signal, to), deadline])
      if (!output || typeof output !== 'object' || Array.isArray(output)) return send(502, 'invalid_provider_response')
      const result = output as Record<string, unknown>
      if (Object.keys(result).length !== terms.length || terms.some(term => !Object.hasOwn(result, term) || typeof result[term] !== 'string' || !String(result[term]).trim() || [...String(result[term])].length > 200)) return send(502, 'invalid_provider_response')
      const translations = Object.fromEntries(terms.map(term => [term, String(result[term]).trim()]))
      /* I18N-02: Ukrainian→Czech terms also grow the company's dictionary; the screen gets them back at once */
      if (to === 'cz') await deps.save(token, tenantId, translations)
      return new Response(JSON.stringify({ ok: true, translations }), { headers: cors })
    } catch { return send(controller.signal.aborted ? 504 : 502, controller.signal.aborted ? 'provider_timeout' : 'translation_failed') }
    finally { clearTimeout(timer) }
  }
}
