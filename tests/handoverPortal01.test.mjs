import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPortalHandler } from '../supabase/functions/portal/core.ts'

const SESSION = 'b'.repeat(64), H = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
const post = body => new Request('https://x/functions/v1/portal', { method: 'POST', body: JSON.stringify(body) })
function make() { const calls = []; return { calls, handler: createPortalHandler(async (fn, args) => { calls.push([fn, args]); return { status: 'ok' } }) } }

test('sign_handover passes protocol, name and remark to SQL, cut to their limits', async () => {
  const { calls, handler } = make()
  const r = await handler(post({ action: 'sign_handover', session: SESSION, handover: H, name: 'Jan Novák', comment: 'x'.repeat(400) }))
  assert.deepEqual(await r.json(), { status: 'ok' })
  assert.equal(calls[0][0], 'portal_sign_handover')
  assert.deepEqual({ ...calls[0][1], p_comment: calls[0][1].p_comment.length }, { p_session: SESSION, p_handover: H, p_name: 'Jan Novák', p_comment: 300 })
})

test('bad protocol id or session never reaches the database', async () => {
  const { calls, handler } = make()
  assert.deepEqual(await (await handler(post({ action: 'sign_handover', session: SESSION, handover: 'nope', name: 'X' }))).json(), { status: 'invalid' })
  assert.deepEqual(await (await handler(post({ action: 'sign_handover', session: 'short', handover: H, name: 'X' }))).json(), { status: 'expired' })
  assert.equal(calls.length, 0)
})

test('migration: customer sees only sent or signed protocols, signing needs a name, remark becomes a defect, owner is notified', () => {
  const sql = readFileSync('supabase/migrations/20261228200000_handover_portal.sql', 'utf8')
  assert.match(sql, /h\.status = 'signed' or h\.sent_at is not null/)
  assert.match(sql, /'name_required'/); assert.match(sql, /'by', 'customer'/); assert.match(sql, /'handover\.signed'/)
  assert.match(sql, /signed_via = 'portal'/)
  assert.match(sql, /grant execute on function public\.portal_sign_handover\(text, uuid, text, text\) to service_role/)
  assert.doesNotMatch(sql, /to (anon|authenticated)/)
})
