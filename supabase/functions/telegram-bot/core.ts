type TelegramUpdate = { update_id?: unknown; message?: { text?: unknown; chat?: { id?: unknown; type?: unknown } } }
type Settings = { secret: string; miniAppUrl: string }
type TelegramCall = (method: string, body: Record<string, unknown>) => Promise<void>

const INTRO = "Вітаємо в RENOVATION OS. Оберіть потрібний розділ у меню."
const FALLBACK = "Оберіть розділ у меню або скористайтеся /start."
const KEYBOARD = { keyboard: [[{ text: 'Калькулятор' }, { text: "Мій об'єкт" }], [{ text: 'Рахунки' }, { text: 'Власнику' }]], resize_keyboard: true }

export function createWebhookHandler(settings: Settings, call: TelegramCall) {
  // Best effort only: isolates don't share memory; eviction or restart permits replay.
  const seen = new Map<number, Promise<void>>()
  const limit = 2048
  return async (request: Request): Promise<Response> => {
    if (!settings.secret || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== settings.secret) return new Response('Unauthorized', { status: 401 })
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
    let update: TelegramUpdate
    try { update = await request.json() as TelegramUpdate } catch { return new Response('Invalid JSON', { status: 400 }) }
    if (!update || !Number.isSafeInteger(update.update_id)) return new Response('Invalid update', { status: 400 })
    const id = update.update_id as number
    const existing = seen.get(id)
    if (existing) { try { await existing; return new Response('OK') } catch { return new Response('Telegram unavailable', { status: 502 }) } }
    const processing = (async () => {
      const message = update.message
      if (!message || typeof message.text !== 'string' || typeof message.chat?.id !== 'number' || !Number.isSafeInteger(message.chat.id)) return
      const text = message.text.trim()
      const start = /^\/start(?:@[A-Za-z0-9_]+)?(?:\s+(\S+))?$/.exec(text)
      if (start) {
        const companyToken = start[1]?.match(/^c_([A-Za-z0-9_-]+)$/)?.[1]
        if (message.chat.type === 'private') {
          let url: URL
          try { url = new URL(settings.miniAppUrl) } catch { throw new Error('Invalid MINIAPP_URL') }
          if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error('Invalid MINIAPP_URL')
          await call('setChatMenuButton', { chat_id: message.chat.id, menu_button: { type: 'web_app', text: 'Відкрити', web_app: { url: url.href } } })
        }
        await call('sendMessage', { chat_id: message.chat.id, text: companyToken ? 'Це бот компанії Тестова компанія.' : INTRO, reply_markup: KEYBOARD })
      } else {
        await call('sendMessage', { chat_id: message.chat.id, text: FALLBACK })
      }
    })()
    seen.set(id, processing)
    try {
      await processing
      while (seen.size > limit) { const oldest = seen.keys().next().value; if (oldest === undefined) break; seen.delete(oldest) }
      return new Response('OK')
    } catch { seen.delete(id); return new Response('Telegram unavailable', { status: 502 }) }
  }
}

export function createTelegramCall(token: string, fetchImpl: typeof fetch = fetch): TelegramCall {
  return async (method, body) => {
    if (!token) throw new Error('TELEGRAM_BOT_TOKEN not configured')
    const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const result = await response.json() as { ok?: boolean }
    if (!response.ok || result.ok !== true) throw new Error('Telegram request failed')
  }
}
