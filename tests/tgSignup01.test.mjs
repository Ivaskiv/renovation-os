import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createMiniAppAuth, initUser } from '../supabase/functions/miniapp-auth/core.ts'
import { createWebhookHandler, createNotifier } from '../supabase/functions/telegram-bot/core.ts'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const m = await server.ssrLoadModule('/src/domain/miniApp.ts')
test.after(() => server.close())
const BOT = '123456:TEST-token', NOW = 1798500000
function sign(fields) {
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(BOT).digest()
  const p = new URLSearchParams(fields); p.set('hash', createHmac('sha256', secret).update(check).digest('hex')); return p.toString()
}
const initData = sign({ auth_date: String(NOW - 60), user: JSON.stringify({ id: 4242, first_name: 'Petr', language_code: 'cs' }) })
const req = (body, jwt) => new Request('https://x/miniapp-auth', { method: 'POST', headers: jwt ? { Authorization: 'Bearer ' + jwt } : {}, body: JSON.stringify(body) })

function deps(o = {}) {
  const log = []
  return { log, d: { botToken: BOT, now: () => NOW * 1000, identity: async () => ({ kind: 'none' }), ownerToken: async () => null, signup: {
    account: async () => null, createUser: async (tg, first) => { log.push(['create', tg, first]); return 'u-new' },
    register: async (tg, user, company, first, lang) => { log.push(['register', tg, user, company, first, lang]); return { status: 'pending', company } },
    userFromToken: async jwt => jwt === 'good-jwt' ? 'u-owner' : null,
    linkOwner: async (tg, user) => { log.push(['link', tg, user]); return { status: 'linked' } }, ...o } } }
}

test('register: a stranger gets a passwordless account and a pending request; name and language from Telegram', async () => {
  const { log, d } = deps()
  const r = await (await createMiniAppAuth(d)(req({ initData, action: 'register', company: '  Stavby Novák  ' }))).json()
  assert.deepEqual(r, { kind: 'pending', company: 'Stavby Novák' })
  assert.deepEqual(log, [['create', 4242, 'Petr'], ['register', 4242, 'u-new', 'Stavby Novák', 'Petr', 'cz']])
  assert.deepEqual(initUser(initData), { first: 'Petr', lang: 'cz' })
})

test('register reuses the same account, refuses bad names, forged data and people who are already in', async () => {
  const again = deps({ account: async () => 'u-old' })
  await createMiniAppAuth(again.d)(req({ initData, action: 'register', company: 'Firma' }))
  assert.equal(again.log.some(x => x[0] === 'create'), false)
  assert.equal(again.log[0][2], 'u-old')
  assert.equal((await createMiniAppAuth(deps().d)(req({ initData, action: 'register', company: 'x' }))).status, 400)
  assert.equal((await createMiniAppAuth(deps().d)(req({ initData: initData.replace('4242', '4243'), action: 'register', company: 'Firma' }))).status, 401)
  const owner = deps(); owner.d.identity = async () => ({ kind: 'owner', user_id: 'u' })
  assert.deepEqual(await (await createMiniAppAuth(owner.d)(req({ initData, action: 'register', company: 'Firma' }))).json(), { kind: 'none', status: 'member' })
  assert.equal(owner.log.length, 0, 'no account and no request for someone already linked')
})

test('link: only with a real session; the database decides owner / taken', async () => {
  const { log, d } = deps()
  assert.equal((await createMiniAppAuth(d)(req({ initData, action: 'link' }))).status, 401)
  assert.equal((await createMiniAppAuth(d)(req({ initData, action: 'link' }, 'bad'))).status, 401)
  assert.deepEqual(await (await createMiniAppAuth(d)(req({ initData, action: 'link' }, 'good-jwt'))).json(), { kind: 'none', status: 'linked' })
  assert.deepEqual(log, [['link', 4242, 'u-owner']])
})

test('who-is-this answers «pending» with the company; the screen reads it and the notices', async () => {
  const { d } = deps(); d.identity = async () => ({ kind: 'pending', company: 'Firma' })
  const r = await (await createMiniAppAuth(d)(req({ initData }))).json()
  assert.deepEqual(m.readMiniAuth(r), { kind: 'pending', company: 'Firma' })
  assert.deepEqual(m.readMiniAuth({ kind: 'none', status: 'linked' }), { kind: 'none', status: 'linked' })
  assert.deepEqual(m.readMiniAuth({ kind: 'none', status: '<script>' }), { kind: 'none' })
  assert.match(m.gateNotice('taken', true), /іншої фірми/); assert.match(m.gateNotice('busy', false), /zítra/); assert.equal(m.gateNotice('x', true), null)
})

test('bot: admin taps approve; the outbox is sent and marked; strangers are pointed to the app, not the website', async () => {
  const calls = [], reviews = []
  const store = { consumeLink: async () => null, unlink: async () => 0, digest: async () => [], adminReview: async (c, id, y) => { reviews.push([c, id, y]); return { status: 'APPROVED', company: 'Firma' } } }
  const h = createWebhookHandler({ secret: 's', miniAppUrl: '' }, async (method, body) => calls.push({ method, body }), store)
  const id = '11111111-2222-4333-8444-555555555555'
  await h(new Request('https://x', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 's' }, body: JSON.stringify({ update_id: 1, callback_query: { id: 'q', data: 'adm:y:' + id, message: { message_id: 9, chat: { id: 50, type: 'private' } } } }) }))
  assert.deepEqual(reviews, [[50, id, true]])
  assert.match(calls.find(c => c.method === 'editMessageText').body.text, /Активовано: «Firma»/)
  const sent = [], marked = []
  const notify = createNotifier('cron', async (method, body) => { sent.push(body) }, { pending: async () => [], markNotified: async () => {}, linkedChats: async () => [], digest: async () => [],
    outbox: async () => [{ id: 7, chat_id: 4242, text: '🎉 Фірму «Firma» активовано!', markup: null }], markOutbox: async ids => marked.push(...ids) })
  const r = await (await notify(new Request('https://x/notify', { method: 'POST', headers: { 'x-cron-secret': 'cron' }, body: '{}' }))).json()
  assert.equal(r.outbox, 1); assert.deepEqual(marked, [7]); assert.equal(sent[0].chat_id, 4242)
  const w = readFileSync(new URL('../supabase/functions/telegram-bot/welcome.ts', import.meta.url), 'utf8')
  assert.match(w, /Створити мою фірму/); assert.doesNotMatch(w, /Кабінеті власника/)
})

test('the gate offers both ways in and the migration keeps the approval step', () => {
  const g = readFileSync(new URL('../src/app/MiniAppGate.tsx', import.meta.url), 'utf8')
  assert.match(g, /action: 'register'/); assert.match(g, /action: 'link'/); assert.match(g, /signInWithPassword/)
  const sql = readFileSync(new URL('../supabase/migrations/20261229210000_telegram_signup.sql', import.meta.url), 'utf8')
  assert.match(sql, /'PENDING'/); assert.match(sql, /review_company_activation_request/); assert.match(sql, /v_today >= 30/)
  assert.match(sql, /grant execute on function[\s\S]*to service_role;/); assert.doesNotMatch(sql, /to authenticated/)
})

test('SIGNUP-02: a new company is active at once (database trigger), the mini app signs the owner straight in', () => {
  const sql = readFileSync('supabase/migrations/20261231100000_instant_activation.sql', 'utf8')
  assert.match(sql, /after insert on public\.company_activation_requests/)
  assert.match(sql, /perform public\.provision_tenant_owner\(new\.requester_user_id, new\.company_name, new\.id\)/)
  assert.match(sql, /v_recent < 50/)
  assert.match(readFileSync('supabase/functions/miniapp-auth/core.ts', 'utf8'), /r\.status === 'approved'/)
  assert.match(readFileSync('src/app/MiniAppGate.tsx', 'utf8'), /r\.kind === 'owner'\) \{ onSignedIn\(\); return \}/)
  assert.match(readFileSync('src/features/company/CompanyActivationForm.tsx', 'utf8'), /saved\.status === 'APPROVED'/)
})
