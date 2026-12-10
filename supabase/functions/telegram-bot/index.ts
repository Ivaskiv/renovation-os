import { createTelegramCall, createWebhookHandler } from './core.ts'

const handler = createWebhookHandler({
  secret: Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '',
  miniAppUrl: Deno.env.get('MINIAPP_URL') ?? '',
}, createTelegramCall(Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''))

Deno.serve(handler)
