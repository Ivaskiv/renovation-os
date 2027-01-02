import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPortalHandler } from '../supabase/functions/portal/core.ts'

const TOKEN = 'a'.repeat(48), SESSION = 'b'.repeat(64)
const post = body => new Request('https://x/functions/v1/portal', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })
function make(answer = { status: 'ok' }) {
  const calls = []
  return { calls, handler: createPortalHandler(async (fn, args) => { calls.push([fn, args]); if (answer instanceof Error) throw answer; return answer }) }
}

test('login passes the token and 4 digits to SQL; bad shapes never reach the database', async () => {
  const { calls, handler } = make({ status: 'ok', session: SESSION, kind: 'customer' })
  const ok = await handler(post({ action: 'login', token: TOKEN, digits: '12 34' }))
  assert.deepEqual(await ok.json(), { status: 'ok', session: SESSION, kind: 'customer' })
  assert.deepEqual(calls, [['portal_login', { p_token: TOKEN, p_digits: '1234' }]])
  for (const token of ['short', 'Z'.repeat(48), 42]) assert.deepEqual(await (await handler(post({ action: 'login', token, digits: '1234' }))).json(), { status: 'invalid' })
  assert.equal(calls.length, 1)
})

test('view and decide need a well-formed session; comment is cut to 1000 characters', async () => {
  const { calls, handler } = make({ status: 'ok' })
  assert.deepEqual(await (await handler(post({ action: 'view', session: 'nope' }))).json(), { status: 'expired' })
  await handler(post({ action: 'view', session: SESSION }))
  await handler(post({ action: 'decide', session: SESSION, decision: 'reject', comment: 'x'.repeat(1500) }))
  assert.deepEqual(await (await handler(post({ action: 'decide', session: SESSION, decision: 'delete' }))).json(), { status: 'invalid' })
  assert.equal(calls.length, 2)
  assert.equal(calls[0][0], 'portal_view')
  assert.equal(calls[1][1].p_comment.length, 1000)
})

test('CORS preflight, wrong method, broken JSON, oversize body and database errors give safe answers', async () => {
  const { handler } = make(new Error('boom'))
  assert.equal((await handler(new Request('https://x', { method: 'OPTIONS' }))).status, 204)
  assert.equal((await handler(new Request('https://x', { method: 'GET' }))).status, 405)
  assert.equal((await handler(post('{oops'))).status, 400)
  assert.equal((await handler(post('x'.repeat(17000)))).status, 413)
  const failed = await handler(post({ action: 'view', session: SESSION }))
  assert.equal(failed.status, 500)
  assert.deepEqual(await failed.json(), { status: 'error' })
  assert.equal(failed.headers.get('Cache-Control'), 'no-store')
})
