import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createPortalHandler } from '../supabase/functions/portal/core.ts'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const f = await server.ssrLoadModule('/src/domain/feedback.ts')
test.after(() => server.close())
const SESSION = 'b'.repeat(64)
const post = body => new Request('https://x/portal', { method: 'POST', body: JSON.stringify(body) })

test('the screen is sent, a portal token never is', () => {
  assert.equal(f.pageOf('#portal=' + 'a'.repeat(48)), 'portal')
  assert.equal(f.pageOf('#projects?project=1&tab=estimate'), 'projects')
  assert.equal(f.pageOf(''), 'overview')
})

test('text of 2–2000 characters, stars optional 1–5', () => {
  assert.equal(f.validFeedback(' ', null), false); assert.equal(f.validFeedback('ok', null), true)
  assert.equal(f.validFeedback('x'.repeat(2001), null), false); assert.equal(f.validFeedback('добре', 6), false); assert.equal(f.validFeedback('добре', 5), true)
})

test('portal feedback: kind checked, rating cleaned, text cut before SQL', async () => {
  const calls = []; const h = createPortalHandler(async (fn, args) => { calls.push([fn, args]); return { status: 'ok' } })
  assert.deepEqual(await (await h(post({ action: 'feedback', session: SESSION, kind: 'spam', body: 'x' }))).json(), { status: 'invalid' })
  await h(post({ action: 'feedback', session: SESSION, kind: 'bug', rating: 9, body: 'x'.repeat(2500), page: 'customer' }))
  assert.equal(calls.length, 1); assert.equal(calls[0][0], 'portal_feedback')
  assert.equal(calls[0][1].p_rating, null); assert.equal(calls[0][1].p_body.length, 2000); assert.equal(calls[0][1].p_kind, 'bug')
})

test('migration: owners write only as themselves, read only their own; admin reads all; portal through service role; daily limit', () => {
  const sql = readFileSync('supabase/migrations/20261228260000_app_feedback.sql', 'utf8')
  assert.match(sql, /source = 'owner' and user_id = \(select auth\.uid\(\)\)/)
  assert.match(sql, /user_id = \(select auth\.uid\(\)\) or public\.is_platform_admin\(\)/)
  assert.match(sql, />= 20 then/); assert.match(sql, /grant execute on function public\.portal_feedback\(text, text, integer, text, text\) to service_role/)
  assert.doesNotMatch(sql, /to anon/)
})
