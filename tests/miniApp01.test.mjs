import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createMiniAppAuth, verifyInitData } from '../supabase/functions/miniapp-auth/core.ts'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const m = await server.ssrLoadModule('/src/domain/miniApp.ts')
test.after(() => server.close())
const BOT = '123456:TEST-token', NOW = 1798500000
function sign(fields, token = BOT) {
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(token).digest()
  const p = new URLSearchParams(fields); p.set('hash', createHmac('sha256', secret).update(check).digest('hex')); return p.toString()
}
const good = sign({ auth_date: String(NOW - 60), query_id: 'AAE', user: JSON.stringify({ id: 777001, first_name: 'Vira' }) })

test('genuine fresh initData gives the Telegram user; forged, foreign-bot or stale data does not', async () => {
  assert.equal(await verifyInitData(good, BOT, NOW), 777001)
  assert.equal(await verifyInitData(good.replace('777001', '777002'), BOT, NOW), null, 'changed user')
  assert.equal(await verifyInitData(good, '999:OTHER', NOW), null, 'signed for another bot')
  assert.equal(await verifyInitData(sign({ auth_date: String(NOW - 90000), user: '{"id":1}' }), BOT, NOW), null, 'older than a day')
  assert.equal(await verifyInitData('user=%7B%22id%22%3A1%7D', BOT, NOW), null, 'no hash')
})

test('owner gets a sign-in token, worker a portal session, a stranger nothing', async () => {
  const req = data => new Request('https://x/miniapp-auth', { method: 'POST', body: JSON.stringify({ initData: data }) })
  const make = who => createMiniAppAuth({ botToken: BOT, now: () => NOW * 1000, identity: async () => who, ownerToken: async id => id === 'u1' ? 'ab'.repeat(20) : null })
  assert.deepEqual(await (await make({ kind: 'owner', user_id: 'u1' })(req(good))).json(), { kind: 'owner', token_hash: 'ab'.repeat(20) })
  assert.deepEqual(await (await make({ kind: 'worker', session: 'c'.repeat(64) })(req(good))).json(), { kind: 'worker', session: 'c'.repeat(64) })
  assert.deepEqual(await (await make({ kind: 'none' })(req(good))).json(), { kind: 'none' })
  const forged = await make({ kind: 'owner', user_id: 'u1' })(req(good.replace('Vira', 'Eve')))
  assert.equal(forged.status, 401); assert.deepEqual(await forged.json(), { kind: 'none' })
})

test('the web side: launched from Telegram, answers are checked', () => {
  assert.equal(m.launchedInTelegram('#tgWebAppData=query_id%3D1&tgWebAppVersion=8.0'), true)
  assert.equal(m.launchedInTelegram('#projects'), false)
  assert.deepEqual(m.readMiniAuth({ kind: 'worker', session: 'x' }), { kind: 'none' })
  assert.deepEqual(m.readMiniAuth({ kind: 'owner', token_hash: 'ab'.repeat(20) }), { kind: 'owner', token_hash: 'ab'.repeat(20) })
})

test('migration: ДЕМО never gets in, service role only', () => {
  const sql = readFileSync('supabase/migrations/20261229120000_miniapp_identity.sql', 'utf8')
  assert.match(sql, /active and not is_demo/); assert.match(sql, /to service_role;\s*$/); assert.doesNotMatch(sql, /to (anon|authenticated)/)
})
