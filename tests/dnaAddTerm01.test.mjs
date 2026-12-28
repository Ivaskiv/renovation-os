import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const s = await server.ssrLoadModule('/src/features/dna/service.ts')
test.after(() => server.close())
const fake = (error = null) => { const seen = []; return { seen, from: () => ({ insert: row => { seen.push(row); return Promise.resolve({ error }) } }) } }

test('UA owner: term + optional Czech translation; verified only with a translation', async () => {
  const c = fake()
  await s.addDnaTerm(c, 't', '  Шпаклювання   стін ', 'Stěrkování stěn', 'ua')
  await s.addDnaTerm(c, 't', 'Грунтування', '', 'ua')
  assert.deepEqual(c.seen[0], { tenant_id: 't', ua: 'Шпаклювання стін', cs: 'Stěrkování stěn', source: 'owner', verified: true })
  assert.deepEqual(c.seen[1], { tenant_id: 't', ua: 'Грунтування', cs: '', source: 'owner', verified: false })
})

test('CZ owner writes in Czech: the term is its own translation', async () => {
  const c = fake()
  await s.addDnaTerm(c, 't', 'Penetrace', 'ignored', 'cz')
  assert.equal(c.seen[0].ua, 'Penetrace'); assert.equal(c.seen[0].cs, 'Penetrace'); assert.equal(c.seen[0].verified, true)
})

test('empty, too long and duplicate terms are refused clearly', async () => {
  await assert.rejects(s.addDnaTerm(fake(), 't', '   ', '', 'ua'), /invalid_term/)
  await assert.rejects(s.addDnaTerm(fake(), 't', 'x'.repeat(201), '', 'ua'), /invalid_term/)
  await assert.rejects(s.addDnaTerm(fake({ code: '23505' }), 't', 'Плитка', '', 'ua'), /duplicate_term/)
})
