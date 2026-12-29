import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runSetup } from '../supabase/functions/telegram-bot/core.ts'

test('setup points the webhook at this function with the secret, sets the menu button and reports without secrets', async () => {
  const calls = []; let url = ''
  const api = async (method, body = {}) => {
    calls.push([method, body])
    if (method === 'getMe') return { ok: true, result: { username: 'renovation_os_bot' } }
    if (method === 'getWebhookInfo') return { ok: true, result: { url, last_error_message: url ? undefined : 'Wrong response from the webhook: 401', pending_update_count: 3 } }
    if (method === 'setWebhook') { url = body.url; return { ok: true } }
    return { ok: true }
  }
  const r = await runSetup({ api, selfUrl: 'https://x.supabase.co/functions/v1/telegram-bot', secret: 'S3CRET', app: 'https://app.example/' })
  assert.equal(r.bot, '@renovation_os_bot'); assert.equal(r.webhook_before, '(не встановлено)'); assert.equal(r.webhook_ok, true); assert.equal(r.menu_button, 'ok')
  const set = calls.find(c => c[0] === 'setWebhook')[1]
  assert.equal(set.secret_token, 'S3CRET'); assert.deepEqual(set.allowed_updates, ['message', 'callback_query'])
  assert.doesNotMatch(JSON.stringify(r), /S3CRET/, 'the secret is never shown')
  assert.equal(calls.find(c => c[0] === 'setChatMenuButton')[1].menu_button.web_app.url, 'https://app.example/')
})

test('a wrong token is reported plainly', async () => {
  const r = await runSetup({ api: async m => m === 'getMe' ? { ok: false, description: 'Unauthorized' } : { ok: false }, selfUrl: 'u', secret: '', app: null })
  assert.match(r.bot, /TOKEN NOT VALID/); assert.equal(r.webhook_ok, false); assert.match(r.webhook_secret, /MISSING/)
})
