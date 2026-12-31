import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

/* RPC-BIND: supabase-js `rpc` uses `this`; taken off the client it throws before any request
   («Cannot read properties of undefined (reading 'rest')»). That silently broke adding workers, the developer test
   panel and «Подивитися очима…». Every cast must keep the client bound. */
const files = (d, out = []) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? files(p, out) : /\.(ts|tsx)$/.test(n) && out.push(p) } return out }

test('a detached supabase rpc throws (why the rule exists)', () => {
  const c = createClient('https://x.supabase.co', 'k')
  const detached = c.rpc
  assert.throws(() => detached('f', {}), /rest/)
  assert.doesNotThrow(() => c.rpc.bind(c)('f', {}))
})
test('no client.rpc is cast without .bind(client)', () => {
  const bad = files('src').flatMap(f => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l]).filter(([, , l]) => /\bclient\.rpc as unknown as/.test(l)))
  assert.deepEqual(bad.map(([f, n]) => `${f}:${n}`), [])
})
