/* IMPORT-URL-01: download a Google Sheet (as .xlsx) or an .xlsx file from Google Drive that is shared "anyone with the link".
   Only Google hosts are contacted (no SSRF): the file id is validated, every redirect hop is checked against the allow-list.
   The bytes go back to the owner's browser, which runs the same preview and import as for an uploaded file. */
export type Kind = 'sheet' | 'drive'
const ALLOWED = [/^docs\.google\.com$/, /^drive\.google\.com$/, /^drive\.usercontent\.google\.com$/, /^[a-z0-9-]+\.googleusercontent\.com$/]
export const MAX_BYTES = 10 * 1024 * 1024
export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function sourceUrl(kind: Kind, id: string): string | null {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) return null
  return kind === 'sheet' ? `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx` : `https://drive.google.com/uc?export=download&id=${id}`
}
export function allowedHost(url: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password && !u.port && ALLOWED.some(re => re.test(u.hostname)) } catch { return false }
}
const isZip = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04

export type Fetched = { ok: true; bytes: Uint8Array } | { ok: false; status: number; code: 'invalid' | 'not_public' | 'not_found' | 'too_large' | 'not_xlsx' | 'unavailable' }

export async function fetchGoogleFile(kind: Kind, id: string, fetchImpl: typeof fetch = fetch): Promise<Fetched> {
  let url = sourceUrl(kind, id)
  if (!url) return { ok: false, status: 400, code: 'invalid' }
  for (let hop = 0; hop < 5; hop++) {
    let response: Response
    try { response = await fetchImpl(url, { redirect: 'manual', headers: { 'user-agent': 'RenovationOS-import/1' } }) } catch { return { ok: false, status: 502, code: 'unavailable' } }
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get('location')
      if (!next) return { ok: false, status: 502, code: 'unavailable' }
      const target = new URL(next, url).href
      if (!allowedHost(target)) return { ok: false, status: 403, code: 'not_public' } // e.g. accounts.google.com sign-in
      url = target; continue
    }
    if (response.status === 404) return { ok: false, status: 404, code: 'not_found' }
    if (response.status === 401 || response.status === 403) return { ok: false, status: 403, code: 'not_public' }
    if (!response.ok) return { ok: false, status: 502, code: 'unavailable' }
    const declared = Number(response.headers.get('content-length') ?? '0')
    if (declared > MAX_BYTES) return { ok: false, status: 413, code: 'too_large' }
    const reader = response.body?.getReader()
    if (!reader) return { ok: false, status: 502, code: 'unavailable' }
    const parts: Uint8Array[] = []; let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) { await reader.cancel(); return { ok: false, status: 413, code: 'too_large' } }
      parts.push(value)
    }
    const bytes = new Uint8Array(size); let at = 0
    for (const p of parts) { bytes.set(p, at); at += p.byteLength }
    if (!isZip(bytes)) {
      // Google answers private files and the "virus scan" page with HTML; a Drive file that is not .xlsx is not a zip.
      const head = new TextDecoder().decode(bytes.slice(0, 2000)).toLowerCase()
      return { ok: false, status: head.includes('<html') ? 403 : 415, code: head.includes('<html') ? 'not_public' : 'not_xlsx' }
    }
    return { ok: true, bytes }
  }
  return { ok: false, status: 502, code: 'unavailable' }
}

export async function handle(request: Request, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors })
  let body: { kind?: unknown; id?: unknown }
  try { body = await request.json() } catch { return Response.json({ error: 'invalid' }, { status: 400, headers: cors }) }
  const kind = body.kind === 'sheet' || body.kind === 'drive' ? body.kind : null
  if (!kind || typeof body.id !== 'string') return Response.json({ error: 'invalid' }, { status: 400, headers: cors })
  const result = await fetchGoogleFile(kind, body.id, fetchImpl)
  if (!result.ok) return Response.json({ error: result.code }, { status: result.status, headers: cors })
  return new Response(result.bytes, { status: 200, headers: { ...cors, 'content-type': XLSX, 'cache-control': 'no-store' } })
}
