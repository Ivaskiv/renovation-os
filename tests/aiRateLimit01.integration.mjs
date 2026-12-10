import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomBytes, randomUUID } from 'node:crypto'

// Explicit opt-in; creates and removes only a uniquely named test schema on this dev project.
const remote = process.env.AI_RATE_LIMIT_TEST_REMOTE
const run = promisify(execFile)
const project = 'wwchuxorsleofrofhnwi'
test('atomic rolling window allows exactly five concurrent requests', { skip: remote !== project, timeout: 120000 }, async () => {
 const schema = `ai_rate_test_${randomBytes(8).toString('hex')}`
 const query = async sql => {
  const { stdout } = await run('supabase', ['db','query',`--remote=${project}`,'--yes','--output-format','json',sql], { maxBuffer: 1024*1024, timeout: 90000 })
  return JSON.parse(stdout).rows
 }
 const original = await readFile(new URL('../supabase/migrations/20261130185659_analyze_estimate_rate_limit.sql', import.meta.url), 'utf8')
 const migration = original.replaceAll('public.ai_estimate_rate_limits', `${schema}.ai_estimate_rate_limits`).replaceAll('public.consume_ai_estimate_limit', `${schema}.consume_ai_estimate_limit`).replace('if pg_catalog.random() < 0.01 then', 'if true then')
 let created = false
 try {
  await query(`create schema ${schema}; ${migration} create function ${schema}.test_consume(p_user uuid) returns table (allowed boolean, retry_after_seconds integer) language plpgsql as $$ begin perform pg_catalog.set_config('request.jwt.claim.sub', p_user::text, true); return query select x.allowed, x.retry_after_seconds from ${schema}.consume_ai_estimate_limit() x; end $$;`)
  created = true
  await query(`insert into ${schema}.ai_estimate_rate_limits (user_id, updated_at) values ('f0010000-0000-4000-8000-000000000007', pg_catalog.clock_timestamp() - interval '2 days')`)
  const results = await Promise.all(Array.from({length: 12}, () => query(`select * from ${schema}.test_consume('f0010000-0000-4000-8000-000000000003')`)))
  const rows = results.map(result => result[0])
  const stale = await query(`select count(*)::integer as count from ${schema}.ai_estimate_rate_limits where user_id = 'f0010000-0000-4000-8000-000000000007'`)
  assert.equal(stale[0].count,0)
  assert.equal(rows.filter(row => row.allowed).length,5)
  assert.equal(rows.filter(row => !row.allowed).length,7)
  assert.ok(rows.filter(row => !row.allowed).every(row => row.retry_after_seconds >= 1 && row.retry_after_seconds <= 60))
  const independent = await query(`select * from ${schema}.test_consume('f0010000-0000-4000-8000-000000000004')`)
  assert.equal(independent[0].allowed,true)
 } finally {
  if (created) await query(`drop schema ${schema} cascade`)
 }
})

// Opt in separately to exercise the already deployed RPC with a fresh disposable user identity.
test('deployed RPC serializes concurrent requests across sessions', { skip: remote !== project || process.env.AI_RATE_LIMIT_TEST_DEPLOYED !== 'yes', timeout: 120000 }, async () => {
 const id = randomUUID()
 const query = async sql => {
  const { stdout } = await run('supabase', ['db','query',`--remote=${project}`,'--yes','--output-format','json',sql], { maxBuffer: 1024*1024, timeout: 90000 })
  return JSON.parse(stdout).rows
 }
 try {
  const results = await Promise.all(Array.from({length: 12}, () => query(`select pg_catalog.set_config('request.jwt.claim.sub','${id}',true); select * from public.consume_ai_estimate_limit();`)))
  const rows = results.map(result => result[0])
  assert.equal(rows.filter(row => row.allowed).length,5)
  assert.equal(rows.filter(row => !row.allowed).length,7)
  assert.ok(rows.filter(row => !row.allowed).every(row => row.retry_after_seconds >= 1 && row.retry_after_seconds <= 60))
 } finally { await query(`delete from public.ai_estimate_rate_limits where user_id = '${id}'`) }
})
