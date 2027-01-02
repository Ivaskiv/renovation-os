import { createClient } from 'npm:@supabase/supabase-js@2'
import { createAi } from '../_shared/ai.ts'
import type { Owner, VoiceDeps } from './voice.ts'
import type { WorkerDraft } from '../_shared/workerDraft.ts'
import type { Who } from './welcome.ts'
import type { ShiftAnswer } from './shifts.ts'
import { receiptFromModel, receiptRequest, type FileDeps, type FileDraft, type Sender } from './files.ts'
import type { ScDeps } from './subcontractBot.ts'
import { appUrl, runSetup, createNotifier, createTelegramCall, createWebhookHandler, type CrewEvening, type CrewInvite, type CrewLink, type Digest, type NotifyStore, type PendingEvent, type Store } from './core.ts'

// Service role: only this function may call the telegram_* RPCs (granted to service_role only).
const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw new Error(fn + ' failed')
  return data as T
}
const store: Store & NotifyStore = {
  consumeLink: (code, chatId) => rpc<string | null>('telegram_consume_link', { p_code: code, p_chat_id: chatId }),
  unlink: chatId => rpc<number>('telegram_unlink_chat', { p_chat_id: chatId }),
  digest: chatId => rpc<Digest[]>('telegram_digest', { p_chat_id: chatId }),
  claimInvite: (code, chatId) => rpc<CrewInvite>('crew_claim_invite', { p_code: code, p_chat_id: chatId }),
  confirmContact: (chatId, phone) => rpc<CrewLink>('crew_confirm_contact', { p_chat_id: chatId, p_phone: phone }),
  unlinkCrew: chatId => rpc<number>('crew_unlink_chat', { p_chat_id: chatId }),
  whoami: chatId => rpc<Who>('telegram_whoami', { p_chat_id: chatId }),
  shift: (chatId, action, project) => rpc<ShiftAnswer>('telegram_shift', { p_chat_id: chatId, p_action: action, p_project: project ?? null }),
  adminReview: (chatId, request, approve) => rpc<{ status: string; company?: string }>('telegram_admin_review', { p_chat_id: chatId, p_request: request, p_approve: approve }),
  tasks: chatId => rpc<{ computed_at: string; tasks: { key: string; ua: string; cz: string }[] } | null>('telegram_tasks', { p_chat_id: chatId }),
  outbox: () => rpc<{ id: number; chat_id: number; text: string; markup: unknown }[]>('telegram_outbox_take'),
  markOutbox: async ids => { await rpc<null>('telegram_outbox_mark', { p_ids: ids }) },
  crewEvening: () => rpc<CrewEvening[]>('crew_evening'),
  pending: () => rpc<PendingEvent[]>('telegram_pending_events'),
  markNotified: async ids => { await rpc<null>('telegram_mark_notified', { p_ids: ids }) },
  linkedChats: async () => {
    const { data, error } = await db.from('telegram_links').select('chat_id')
    if (error) throw new Error('telegram_links failed')
    return [...new Set((data ?? []).map(r => Number(r.chat_id)))]
  },
}

const token = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const call = createTelegramCall(token)

let cachedBotName: string | null = null
async function botName(): Promise<string | null> {
  if (cachedBotName) return cachedBotName
  const r = await fetch(`https://api.telegram.org/bot${token}/getMe`).then(x => x.json()).catch(() => null) as { ok?: boolean; result?: { username?: string } } | null
  cachedBotName = r?.ok && r.result?.username ? r.result.username : null
  return cachedBotName
}
/* VOICE-01: owner commands by voice/text. Drafts live in telegram_drafts (service role only). */
const voice: VoiceDeps = {
  owner: chatId => rpc<Owner | null>('telegram_owner_of_chat', { p_chat_id: chatId }),
  async getDraft(chatId) {
    const { data, error } = await db.from('telegram_drafts').select('fields,asking').eq('chat_id', chatId).gt('expires_at', new Date().toISOString()).maybeSingle()
    if (error) throw new Error('telegram_drafts failed')
    return data ? { fields: data.fields as WorkerDraft, asking: data.asking as string | null } : null
  },
  async saveDraft(chatId, owner, fields, asking) {
    const now = new Date()
    const { error } = await db.from('telegram_drafts').upsert({ chat_id: chatId, tenant_id: owner.tenant_id, user_id: owner.user_id, kind: 'add_worker', fields, asking,
      updated_at: now.toISOString(), expires_at: new Date(now.getTime() + 30 * 60000).toISOString() })
    if (error) throw new Error('telegram_drafts failed')
  },
  async clearDraft(chatId) { const { error } = await db.from('telegram_drafts').delete().eq('chat_id', chatId); if (error) throw new Error('telegram_drafts failed') },
  addMember: chatId => rpc<{ status: string; id?: string; name?: string; reason?: string }>('telegram_add_member', { p_chat_id: chatId }),
  /* BOT-WORKER-NEXT */
  next: {
    objects: chatId => rpc('telegram_owner_objects', { p_chat_id: chatId }),
    assign: (chatId, member, project, span) => rpc('telegram_owner_assign', { p_chat_id: chatId, p_member: member, p_project: project, p_span: span }),
    invite: (chatId, member) => rpc('telegram_owner_invite', { p_chat_id: chatId, p_member: member }),
    botLink: async start => { const name = await botName(); return name ? `https://t.me/${name}?start=${start}` : null },
    openShifts: chatId => rpc('telegram_owner_open_shifts', { p_chat_id: chatId }),
    endShift: (chatId, member, end) => rpc('telegram_owner_end_shift', { p_chat_id: chatId, p_member: member, p_end: end }),
  },
  app: appUrl(Deno.env.get('MINIAPP_URL') ?? ''),
  async audio(fileId) {
    const meta = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`)
    const info = await meta.json() as { ok?: boolean; result?: { file_path?: string; file_size?: number } }
    if (!info.ok || !info.result?.file_path || (info.result.file_size ?? 0) > 8 * 1024 * 1024) throw new Error('telegram_file')
    const file = await fetch(`https://api.telegram.org/file/bot${token}/${info.result.file_path}`)
    if (!file.ok) throw new Error('telegram_file')
    return await file.blob()
  },
  ai: createAi(k => Deno.env.get(k)),
  /* MSG-01: owner → customer messages with a checked translation */
  client: {
    projects: chatId => rpc('telegram_client_projects', { p_chat_id: chatId }),
    draftPut: async (chatId, body) => { await rpc<null>('telegram_client_draft_put', { p_chat_id: chatId, p_body: body }) },
    draftTake: chatId => rpc<string | null>('telegram_client_draft_take', { p_chat_id: chatId }),
    translate: (text, to) => { const t = createAi(k => Deno.env.get(k)).translate; if (!t) throw new Error('provider_not_configured'); return t(text, to) },
    save: (chatId, project, src, out, checks) => rpc('telegram_client_msg_save', { p_chat_id: chatId, p_project: project, p_src: src, p_out: out, p_checks: checks }),
    send: (chatId, msg) => rpc('telegram_client_msg_send', { p_chat_id: chatId, p_msg: msg }),
    incoming: (chatId, msg) => rpc('telegram_client_msg_get', { p_chat_id: chatId, p_msg: msg }),
  },
}
/* FILES-02: photos and receipts. Upload goes to the private bucket with the service role; telegram_save_file re-checks
   the sender and the object before anything is recorded. */
const ai = createAi(k => Deno.env.get(k))
async function telegramFile(fileId: string, max: number): Promise<Blob> {
  const meta = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`)
  const info = await meta.json() as { ok?: boolean; result?: { file_path?: string; file_size?: number } }
  if (!info.ok || !info.result?.file_path || (info.result.file_size ?? 0) > max) throw new Error('telegram_file')
  const file = await fetch(`https://api.telegram.org/file/bot${token}/${info.result.file_path}`)
  if (!file.ok) throw new Error('telegram_file')
  return await file.blob()
}
const files: FileDeps = {
  sender: chatId => rpc<Sender | null>('telegram_file_sender', { p_chat_id: chatId }),
  async getDraft(chatId) {
    const { data, error } = await db.from('telegram_file_drafts').select('fields').eq('chat_id', chatId).gt('expires_at', new Date().toISOString()).maybeSingle()
    if (error) throw new Error('telegram_file_drafts failed')
    return data ? data.fields as FileDraft : null
  },
  async saveDraft(chatId, tenantId, fields) {
    const { error } = await db.from('telegram_file_drafts').upsert({ chat_id: chatId, tenant_id: tenantId, fields, expires_at: new Date(Date.now() + 30 * 60000).toISOString() })
    if (error) throw new Error('telegram_file_drafts failed')
  },
  async clearDraft(chatId) { const { error } = await db.from('telegram_file_drafts').delete().eq('chat_id', chatId); if (error) throw new Error('telegram_file_drafts failed') },
  download: fileId => telegramFile(fileId, 10 * 1024 * 1024),
  async upload(path, file, mime) { const { error } = await db.storage.from('project-files').upload(path, file, { contentType: mime, upsert: false }); if (error) throw new Error('upload failed') },
  async remove(path) { await db.storage.from('project-files').remove([path]) },
  save: (chatId, a) => rpc<{ status: string; project?: string }>('telegram_save_file', { p_chat_id: chatId, p_project: a.project, p_kind: a.kind, p_path: a.path, p_caption: a.caption,
    p_amount_cents: a.receipt?.amount_cents ?? null, p_vendor: a.receipt?.vendor ?? null, p_date: a.receipt?.date ?? null }),
  async readReceipt(image, mime) {
    const model = Deno.env.get('OPENAI_MODEL') ?? ''
    if (!ai.receipt || !model) throw new Error('provider_not_configured')
    const bytes = new Uint8Array(await image.arrayBuffer())
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return receiptFromModel(await ai.receipt(receiptRequest(model, `data:${mime};base64,${btoa(bin)}`)))
  },
  uuid: () => crypto.randomUUID(),
}
/* BOT-SUBCONTRACT: OSVČ subcontractor — milestones, invoices, extra work; the owner decides with buttons */
const sc: ScDeps = {
  me: chatId => rpc('telegram_sc_of_chat', { p_chat_id: chatId }),
  submit: (chatId, ms) => rpc('telegram_sc_submit', { p_chat_id: chatId, p_milestone: ms }),
  invoice: (chatId, sub, kind, ms, number) => rpc('telegram_sc_invoice', { p_chat_id: chatId, p_sub: sub, p_kind: kind, p_milestone: ms, p_number: number }),
  extra: (chatId, sub, title, cents) => rpc('telegram_sc_extra', { p_chat_id: chatId, p_sub: sub, p_title: title, p_amount_cents: cents }),
  state: async (chatId, kind, payload) => { await rpc<null>('telegram_sc_state', { p_chat_id: chatId, p_kind: kind, p_payload: payload }) },
  take: chatId => rpc('telegram_sc_take', { p_chat_id: chatId }),
  msDecide: (chatId, ms, accept) => rpc('telegram_owner_ms_decide', { p_chat_id: chatId, p_milestone: ms, p_accept: accept }),
  invApprove: (chatId, inv) => rpc('telegram_owner_inv_approve', { p_chat_id: chatId, p_invoice: inv }),
  confirm: (chatId, payout) => rpc('telegram_payout_confirm', { p_chat_id: chatId, p_payout: payout }),
  addendum: (chatId, id, send) => rpc('telegram_owner_addendum', { p_chat_id: chatId, p_addendum: id, p_send: send }),
  shift: (chatId, ms, approve) => rpc('telegram_owner_ms_shift', { p_chat_id: chatId, p_milestone: ms, p_approve: approve }),
  addendumCz: async (chatId, id, title) => { const t = createAi(k => Deno.env.get(k)).translate; if (!t) return; const r = await t(title, 'cz'); await rpc<null>('telegram_addendum_cz', { p_chat_id: chatId, p_addendum: id, p_title_cz: r.text }) },
  /* SUB-OFFER-01: job offer → scope → visit → changes → both agree */
  offer: {
    view: (chatId, sub) => rpc('telegram_offer_view', { p_chat_id: chatId, p_sub: sub }),
    answer: (chatId, sub, yes) => rpc('telegram_offer_answer', { p_chat_id: chatId, p_sub: sub, p_yes: yes }),
    visit: (chatId, sub, day) => rpc('telegram_offer_visit', { p_chat_id: chatId, p_sub: sub, p_day: day }),
    change: (chatId, sub, e) => rpc('telegram_offer_change', { p_chat_id: chatId, p_sub: sub, p_kind: e.kind, p_line_no: e.line, p_desc: e.description, p_qty: e.quantity, p_unit: e.unit, p_rate: e.rate, p_note: null }),
    decide: (chatId, change, accept) => rpc('telegram_offer_decide', { p_chat_id: chatId, p_change: change, p_accept: accept }),
    ok: (chatId, sub) => rpc('telegram_offer_ok', { p_chat_id: chatId, p_sub: sub }),
    state: async (chatId, sub) => { await rpc<null>('telegram_offer_state', { p_chat_id: chatId, p_sub: sub }) },
    take: chatId => rpc<string | null>('telegram_offer_take', { p_chat_id: chatId }),
    ownerChange: (chatId, change, accept) => rpc('telegram_owner_sc_change', { p_chat_id: chatId, p_change: change, p_accept: accept }),
    ownerOk: (chatId, sub) => rpc('telegram_owner_sc_ok', { p_chat_id: chatId, p_sub: sub }),
    ownerVisit: (chatId, sub) => rpc('telegram_owner_visit', { p_chat_id: chatId, p_sub: sub }),
    today: () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }),
  },
}
const webhook = createWebhookHandler({ secret: Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '', miniAppUrl: Deno.env.get('MINIAPP_URL') ?? '' }, call, store, voice, files, sc)
const notify = createNotifier(Deno.env.get('TELEGRAM_CRON_SECRET') ?? '', call, store, appUrl(Deno.env.get('MINIAPP_URL') ?? ''), secret => rpc<boolean>('telegram_cron_verify', { p_secret: secret }))

async function setup(): Promise<Response> {
  const api = async (method: string, body: Record<string, unknown> = {}) => {
    if (!token) return { ok: false, description: 'TELEGRAM_BOT_TOKEN is not set in Supabase secrets' }
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return await r.json().catch(() => ({ ok: false }))
  }
  const selfUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '') + '/functions/v1/telegram-bot'
  const out = await runSetup({ api, selfUrl, secret: Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '', app: appUrl(Deno.env.get('MINIAPP_URL') ?? '') }).catch(e => ({ error: String(e) }))
  return new Response(JSON.stringify(out, null, 2), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
}

Deno.serve(request => {
  const path = new URL(request.url).pathname
  if (path.endsWith('/setup') && request.method === 'GET') return setup()
  return path.endsWith('/notify') ? notify(request) : webhook(request)
})
