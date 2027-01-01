/* Speech-to-text and field extraction through OpenAI (key and model are Supabase secrets, never in the repo).
   OPENAI_API_KEY, OPENAI_MODEL (extraction), OPENAI_TRANSCRIBE_MODEL (optional, default gpt-4o-mini-transcribe). */
import { extractRequest, fromModel, readModelOutput, type WorkerDraft } from './workerDraft.ts'
import { readTranslation, translateRequest } from './translateCheck.ts'

export type Ai = { transcribe: (audio: Blob, filename: string, prompt?: string) => Promise<string>; extract: (text: string, context?: WorkerDraft) => Promise<ReturnType<typeof fromModel>>; receipt?: (request: unknown) => Promise<unknown>; translate?: (text: string, to: 'cz' | 'ua') => Promise<{ text: string; back: string }> }
export const MAX_AUDIO_BYTES = 8 * 1024 * 1024

export function createAi(env: (k: string) => string | undefined, fetchImpl: typeof fetch = fetch): Ai {
  const key = env('OPENAI_API_KEY') ?? '', model = env('OPENAI_MODEL') ?? '', stt = env('OPENAI_TRANSCRIBE_MODEL') || 'gpt-4o-mini-transcribe'
  return {
    async transcribe(audio, filename, prompt) {
      if (!key) throw new Error('provider_not_configured')
      if (audio.size > MAX_AUDIO_BYTES) throw new Error('audio_too_long')
      const form = new FormData()
      form.append('file', audio, filename)
      form.append('model', stt)
      form.append('prompt', prompt ?? 'Власник ремонтної фірми в Чехії диктує дані працівника: ім’я, спеціальність, ставка в кронах, телефон, DPP, HPP, OSVČ, фушка.')
      const r = await fetchImpl('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(45000) })
      if (!r.ok) throw new Error('provider_error')
      const data = await r.json() as { text?: unknown }
      return typeof data.text === 'string' ? data.text.trim().slice(0, 2000) : ''
    },
    async extract(text, context) {
      if (!key || !model) throw new Error('provider_not_configured')
      const r = await fetchImpl('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(extractRequest(model, text, context)), signal: AbortSignal.timeout(30000) })
      if (!r.ok) throw new Error('provider_error')
      return fromModel(readModelOutput(await r.json()))
    },
    /* Receipt photo → structured JSON (request built by telegram-bot/files.ts receiptRequest). */
    async receipt(request) {
      if (!key) throw new Error('provider_not_configured')
      const r = await fetchImpl('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(request), signal: AbortSignal.timeout(45000) })
      if (!r.ok) throw new Error('provider_error')
      return readModelOutput(await r.json())
    },
    /* MSG-01: owner ↔ customer message, with a back-translation for the checks in translateCheck.ts */
    async translate(text, to) {
      if (!key || !model) throw new Error('provider_not_configured')
      const r = await fetchImpl('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(translateRequest(model, text, to)), signal: AbortSignal.timeout(45000) })
      if (!r.ok) throw new Error('provider_error')
      return readTranslation(readModelOutput(await r.json()))
    },
  }
}
