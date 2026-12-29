/* VOICE-EVERYWHERE: mode=dictate → only the words (for any text field: estimates, notes, Рулетка's chat).
   The prompt hints the trade vocabulary in the language of the screen. */
export const DICTATE_PROMPT = {
  ua: 'Власник ремонтної фірми в Чехії диктує текст: роботи, матеріали, кошторис, об’єкт, адреса, ціни в кронах, м², плитка, шпаклювання, сádrokarton, OSVČ, faktura.',
  cz: 'Majitel stavební firmy v Česku diktuje text: práce, materiál, rozpočet, stavba, adresa, ceny v korunách, m², obklady, sádrokarton, štukování, faktura.',
}

/* VOICE-01 on the site: the 🎤 button (or typed text) → fields of the "new worker" card. Nothing is saved here:
   the owner checks the card and presses "Зберегти" (crew_add_member). Only owners of the tenant may call it. */
import type { Ai } from '../_shared/ai.ts'
import { MAX_AUDIO_BYTES } from '../_shared/ai.ts'
import { ASK_ORDER, nextField, type WorkerDraft } from '../_shared/workerDraft.ts'

export type Deps = { isOwner: (token: string, tenantId: string) => Promise<boolean>; ai: Ai }
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createVoiceHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return json(405, { error: 'method' })
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) return json(401, { error: 'auth' })
    let tenantId = '', text = '', audio: File | null = null, context: WorkerDraft | undefined, mode = '', lang: 'ua' | 'cz' = 'ua'
    try {
      if ((req.headers.get('Content-Type') ?? '').includes('multipart/form-data')) {
        const form = await req.formData()
        tenantId = String(form.get('tenantId') ?? ''); const a = form.get('audio'); audio = a instanceof File ? a : null
        mode = String(form.get('mode') ?? ''); lang = form.get('lang') === 'cz' ? 'cz' : 'ua'
      } else {
        const body = await req.json() as Record<string, unknown>
        tenantId = String(body.tenantId ?? ''); text = typeof body.text === 'string' ? body.text.slice(0, 2000) : ''
        if (body.context && typeof body.context === 'object') context = body.context as WorkerDraft
      }
    } catch { return json(400, { error: 'input' }) }
    if (!uuid.test(tenantId)) return json(400, { error: 'input' })
    if (!(await deps.isOwner(token, tenantId))) return json(403, { error: 'forbidden' })
    if (audio && audio.size > MAX_AUDIO_BYTES) return json(413, { error: 'audio_too_long' })
    if (mode === 'dictate') {
      if (!audio) return json(400, { error: 'input' })
      try { return json(200, { text: (await deps.ai.transcribe(audio, audio.name || 'voice.webm', DICTATE_PROMPT[lang])).slice(0, 2000) }) }
      catch (e) { return json(e instanceof Error && e.message === 'provider_not_configured' ? 503 : 502, { error: 'provider' }) }
    }
    try {
      if (audio) text = await deps.ai.transcribe(audio, audio.name || 'voice.webm')
      if (!text.trim()) return json(200, { text: '', draft: context ?? {}, missing: [], understood: false })
      const r = await deps.ai.extract(text, context)
      const draft = { ...(context ?? {}), ...r.draft }
      return json(200, { text, draft, missing: ASK_ORDER.filter(f => draft[f] === undefined), next: nextField(draft), understood: r.intent === 'add_worker' || Object.keys(r.draft).length > 0 })
    } catch (e) {
      return json(e instanceof Error && e.message === 'provider_not_configured' ? 503 : 502, { error: 'provider' })
    }
  }
}
