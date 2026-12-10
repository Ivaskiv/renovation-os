import test from 'node:test'
import assert from 'node:assert/strict'
import { createTelegramApi, runBot, startReply, validateToken, WELCOME } from '../server/telegram-bot.mjs'

test('polling handles /start through sendMessage with the Ukrainian welcome', async () => {
  const controller = new AbortController()
  const requests = []
  const fetchImpl = async (url, options) => {
    const method = url.slice(url.lastIndexOf('/') + 1)
    requests.push({ method, body: JSON.parse(options.body) })
    if (method === 'sendMessage') controller.abort()
    return { ok: true, json: async () => ({ ok: true, result: method === 'getUpdates' ? [{ update_id: 10, message: { chat: { id: 123, type: 'private' }, text: '/start' } }] : {} }) }
  }
  await runBot({ token: '123:abc_DEF', signal: controller.signal, fetchImpl })
  assert.deepEqual(requests.map((request) => request.method), ['getUpdates', 'sendMessage'])
  assert.deepEqual(requests[1].body, { chat_id: 123, text: WELCOME })
})

test('empty and invalid tokens fail explicitly', () => {
  for (const token of ['', undefined, 'invalid', '123:bad token']) assert.throws(() => validateToken(token), /TELEGRAM_BOT_TOKEN is empty or invalid/)
})

test('Web App button requires a valid HTTPS URL and private chat', () => {
  const message = { chat: { id: 123, type: 'private' }, text: '/start' }
  for (const url of [undefined, '', 'http://example.com', 'not-a-url', 'https://user:pass@example.com']) assert.equal(startReply(message, url).reply_markup, undefined)
  assert.deepEqual(startReply(message, 'https://example.com/app').reply_markup.inline_keyboard[0][0], { text: 'OPEN APP', web_app: { url: 'https://example.com/app' } })
  assert.equal(startReply({ ...message, chat: { id: 123, type: 'group' } }, 'https://example.com').reply_markup, undefined)
  assert.equal(startReply({ ...message, text: '/starting' }, undefined), null)
})

test('Telegram 409 identifies the polling or webhook conflict', async () => {
  const api = createTelegramApi('123:abc', async () => ({ ok: false, status: 409, json: async () => ({ ok: false, error_code: 409 }) }))
  await assert.rejects(api('getUpdates', {}), /Telegram 409 conflict/)
})
