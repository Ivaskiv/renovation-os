import { createClient } from 'npm:@supabase/supabase-js@2'
import { createNotifier, createTelegramCall, createWebhookHandler, type CrewEvening, type CrewInvite, type CrewLink, type Digest, type NotifyStore, type PendingEvent, type Store } from './core.ts'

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
  crewEvening: () => rpc<CrewEvening[]>('crew_evening'),
  pending: () => rpc<PendingEvent[]>('telegram_pending_events'),
  markNotified: async ids => { await rpc<null>('telegram_mark_notified', { p_ids: ids }) },
  linkedChats: async () => {
    const { data, error } = await db.from('telegram_links').select('chat_id')
    if (error) throw new Error('telegram_links failed')
    return [...new Set((data ?? []).map(r => Number(r.chat_id)))]
  },
}

const call = createTelegramCall(Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '')
const webhook = createWebhookHandler({ secret: Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '', miniAppUrl: Deno.env.get('MINIAPP_URL') ?? '' }, call, store)
const notify = createNotifier(Deno.env.get('TELEGRAM_CRON_SECRET') ?? '', call, store)

Deno.serve(request => new URL(request.url).pathname.endsWith('/notify') ? notify(request) : webhook(request))
