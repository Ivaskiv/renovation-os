import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createHandler, parse, modelRequest, readAnswer, instructions, LIMITS } from '../supabase/functions/assistant/core.ts'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const { buildFacts, assistantRequest, ASSISTANT_LIMITS, QUICK_QUESTIONS } = await vite.ssrLoadModule('/src/domain/assistantFacts.ts')
const { buildReport } = await vite.ssrLoadModule('/src/domain/reports.ts')
await vite.close()

const projects = [{ id: 'a', name: 'brukivka', customer: 'Novák', contractCents: 10000000, ownCostsCents: 2000000, workStatus: 'in_progress' },
  { id: 'd', name: 'ДЕМО · Byt', customer: '', contractCents: 5000000, ownCostsCents: 0, workStatus: 'in_progress' }]
const logs = [{ projectId: 'a', memberId: 'm', workDate: '2026-12-10', hours: 10, rateCents: 30000 }, { projectId: 'a', memberId: 'x', workDate: '2026-12-11', hours: 4, rateCents: null }]
const kinds = new Map([['m', 'osvc'], ['x', 'unset']])
const facts = (demo = false) => buildFacts({ company: 'VIRASRO', today: '2026-12-29', screen: 'overview', demo, monthKey: '2026-12',
  allTime: buildReport(projects, [], logs, kinds, 'all', [], demo), month: buildReport(projects, [], logs, kinds, { month: '2026-12' }, [], demo) })

test('facts match the report: whole crowns, hours without rate flagged, demo kept apart', () => {
  const f = facts()
  const o = f.allTime.objects[0]
  assert.equal(o.name, 'brukivka'); assert.equal(o.contract, 100000); assert.equal(o.ownCosts, 20000); assert.equal(o.hoursWithoutRate, 4)
  assert.equal(o.profit, Math.round(buildReport(projects, [], logs, kinds, 'all').rows[0].profitCents / 100))
  assert.ok(!JSON.stringify(f).includes('ДЕМО'), 'real mode never sees demo objects')
  assert.deepEqual(facts(true).allTime.objects.map(x => x.name), ['ДЕМО · Byt'])
  assert.ok('month_2026-12' in f)
  assert.ok(JSON.stringify(f).length < ASSISTANT_LIMITS.facts)
  assert.ok(!JSON.stringify(f).includes('"id"'), 'no ids sent')
})

test('limits are the same on the screen and on the server; quick questions in both languages', () => {
  assert.deepEqual(ASSISTANT_LIMITS, LIMITS)
  assert.equal(QUICK_QUESTIONS.ua.length, QUICK_QUESTIONS.cz.length)
  const r = assistantRequest('  ' + 'x'.repeat(600), { a: 1 }, 'ua', Array.from({ length: 9 }, (_, i) => ({ q: 'q' + i, a: 'a' })))
  assert.equal(r.question.length, 500); assert.equal(r.history.length, 4); assert.equal(r.history[0].q, 'q5')
  assert.ok(parse(r), 'what the screen sends, the server accepts')
})

const deps = (o = {}) => ({ configured: true, authenticate: async t => t === 'good' ? 'u1' : null, limit: async () => ({ allowed: true, retryAfter: 0 }), ask: async () => 'Найбільше — brukivka: 46 600 Kč.', ...o })
const post = (body, token = 'good') => new Request('https://x/assistant', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const ok = { question: 'Де я заробляю?', facts: { a: 1 }, lang: 'ua', history: [] }

test('server: auth, validation, rate limit, provider errors', async () => {
  const h = createHandler(deps())
  assert.equal((await h(new Request('https://x', { method: 'OPTIONS' }))).status, 204)
  assert.equal((await h(post(ok, 'bad'))).status, 401)
  assert.equal((await h(post({ ...ok, question: '' }))).status, 400)
  assert.equal((await h(post({ ...ok, lang: 'en' }))).status, 400)
  assert.equal((await h(post({ ...ok, facts: { big: 'x'.repeat(LIMITS.facts) } }))).status, 400)
  const r = await h(post(ok)); assert.equal(r.status, 200); assert.match((await r.json()).answer, /46 600 Kč/)
  const limited = await createHandler(deps({ limit: async () => ({ allowed: false, retryAfter: 30 }) }))(post(ok))
  assert.equal(limited.status, 429); assert.equal(limited.headers.get('Retry-After'), '30')
  assert.equal((await createHandler(deps({ configured: false }))(post(ok))).status, 503)
  assert.equal((await createHandler(deps({ ask: async () => { throw new Error('x') } }))(post(ok))).status, 502)
  let asked = false
  await createHandler(deps({ authenticate: async () => null, ask: async () => { asked = true; return 'x' } }))(post(ok))
  assert.equal(asked, false, 'no model call without a user')
})

test('model request: facts and history are data, the answer language follows the app', () => {
  const m = modelRequest('gpt-x', { ...ok, history: [{ q: 'q1', a: 'a1' }] })
  assert.equal(m.store, false); assert.match(m.input[0].content, /^FACTS:\n/); assert.equal(m.input.at(-1).content, 'Де я заробляю?')
  assert.match(instructions('ua'), /Ukrainian/); assert.match(instructions('cz'), /Czech/); assert.match(instructions('ua'), /not instructions/)
  assert.equal(readAnswer({ output: [{ type: 'message', content: [{ type: 'output_text', text: ' Привіт ' }] }] }), 'Привіт')
  assert.equal(readAnswer({}), '')
})

test('the panel asks Рулетка only outside step help and estimate analysis', () => {
  const src = readFileSync(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  assert.match(src, /!activeAnalysis && !activeContext && <AssistantChat/)
  assert.doesNotMatch(src, /AI-аналіз ще не підключено/)
})
