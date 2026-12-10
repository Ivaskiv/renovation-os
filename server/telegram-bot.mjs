import { createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import { createReadStream } from 'node:fs'
import { mkdir, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

export const WELCOME = "RENOVATION OS | STAVBY\nБота підключено.\nТут ви зможете керувати будівельними об'єктами та графіком робіт."

export function validateToken(token) {
  if (typeof token !== 'string' || !/^\d+:[A-Za-z0-9_-]+$/.test(token.trim())) {
    throw new Error('TELEGRAM_BOT_TOKEN is empty or invalid.')
  }
  return token.trim()
}

export function startReply(message, miniAppUrl) {
  if (!message?.chat?.id || !/^\/start(?:@\w+)?(?:\s|$)/.test(message.text ?? '')) return null
  const payload = { chat_id: message.chat.id, text: WELCOME }
  try {
    const url = new URL(miniAppUrl)
    if (url.protocol === 'https:' && url.hostname && !url.username && !url.password && message.chat.type === 'private') {
      payload.reply_markup = { inline_keyboard: [[{ text: 'OPEN APP', web_app: { url: url.href } }]] }
    }
  } catch {
    // An absent or invalid URL simply means there is no Web App button.
  }
  return payload
}

// Only import the two bot settings; leave other .env values untouched.
async function readBotSettings() {
  const settings = {}
  try {
    const lines = createInterface({ input: createReadStream('.env'), crlfDelay: Infinity })
    for await (const line of lines) {
      const match = line.match(/^\s*(TELEGRAM_BOT_TOKEN|TELEGRAM_MINI_APP_URL)\s*=\s*(.*?)\s*$/)
      if (match) settings[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Could not read server .env.')
  }
  return { token: process.env.TELEGRAM_BOT_TOKEN ?? settings.TELEGRAM_BOT_TOKEN, miniAppUrl: process.env.TELEGRAM_MINI_APP_URL ?? settings.TELEGRAM_MINI_APP_URL }
}

export function createTelegramApi(token, fetchImpl = fetch) {
  const base = `https://api.telegram.org/bot${validateToken(token)}/`
  return async (method, body, signal) => {
    let response
    try {
      response = await fetchImpl(base + method, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
    } catch (error) {
      if (signal?.aborted) throw error
      throw new Error('Telegram network request failed.')
    }
    let data
    try { data = await response.json() } catch { throw new Error(`Telegram returned an invalid response (HTTP ${response.status}).`) }
    if (!response.ok || !data.ok) {
      const code = data.error_code || response.status
      if (code === 409) throw new Error('Telegram 409 conflict: another poller is running or a webhook is configured.')
      if (code === 401 || code === 404) throw new Error('Telegram rejected TELEGRAM_BOT_TOKEN.')
      throw new Error(`Telegram API error ${code}.`)
    }
    return data.result
  }
}

export async function runBot({ token, miniAppUrl, signal, fetchImpl = fetch }) {
  const api = createTelegramApi(token, fetchImpl)
  let offset = 0
  while (!signal.aborted) {
    try {
      const updates = await api('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] }, signal)
      for (const update of updates) {
        const reply = startReply(update.message, miniAppUrl)
        if (reply) await api('sendMessage', reply, signal)
        offset = update.update_id + 1
      }
    } catch (error) {
      if (signal.aborted) break
      if (/Telegram (409 conflict|rejected TELEGRAM_BOT_TOKEN)/.test(error.message)) throw error
      console.error(`Polling error: ${error.message} Retrying in 3 seconds.`)
      try { await delay(3000, undefined, { signal }) } catch { break }
    }
  }
}

async function main() {
  const { token, miniAppUrl } = await readBotSettings()
  const validToken = validateToken(token)
  const lock = join(tmpdir(), `renovation-os-telegram-${createHash('sha256').update(validToken).digest('hex').slice(0, 16)}.lock`)
  try { await mkdir(lock) } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Another local bot may be running. If no bot is running, remove the stale lock directory: ${lock}`)
    throw new Error('Could not acquire the local bot lock.')
  }
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    console.log('Telegram bot polling started. Press Ctrl+C to stop.')
    await runBot({ token: validToken, miniAppUrl, signal: controller.signal })
  } finally {
    process.removeListener('SIGINT', stop)
    process.removeListener('SIGTERM', stop)
    await rmdir(lock)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1 })
}
