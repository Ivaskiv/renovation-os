import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { commandRequest, createHandler, modelRequest, readAnswer } from './core.ts'

const url = Deno.env.get('SUPABASE_URL') ?? '', anon = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const apiKey = Deno.env.get('OPENAI_API_KEY') ?? '', model = Deno.env.get('OPENAI_ASSISTANT_MODEL') || Deno.env.get('OPENAI_MODEL') || ''
const fail = async (r: Response) => { const e = await r.json().catch(() => null) as { error?: { code?: string; type?: string } } | null; console.error('openai', r.status, model, e?.error?.code ?? e?.error?.type ?? ''); return new Error('provider_error') }
const userClient = (token: string) => createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve(createHandler({
  configured: !!apiKey && !!model,
  async authenticate(token) {
    if (!url || !anon) return null
    const { data, error } = await userClient(token).auth.getUser(token)
    return error ? null : data.user?.id ?? null
  },
  async limit(token) {
    const { data, error } = await userClient(token).rpc('consume_ai_assistant_limit')
    if (error || !Array.isArray(data) || data.length !== 1) throw new Error('rate_limiter_unavailable')
    return { allowed: data[0].allowed, retryAfter: data[0].retry_after_seconds }
  },
  async ask(input, signal) {
    const r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', signal, headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(modelRequest(model, input)) })
    if (!r.ok) throw await fail(r)
    const j = await r.json(), a = readAnswer(j)
    if (!a) console.error('openai empty', model, j?.status ?? '', j?.incomplete_details?.reason ?? '')
    return a
  },
  async command(text, signal) {
    const r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', signal, headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(commandRequest(model, text)) })
    if (!r.ok) throw await fail(r)
    return JSON.parse(readAnswer(await r.json()) || 'null')
  },
}))
