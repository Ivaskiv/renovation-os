import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createVoiceHandler, DICTATE_PROMPT } from '../supabase/functions/voice-command/core.ts'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const d = await vite.ssrLoadModule('/src/domain/dictation.ts')
await vite.close()

test('the 🎤 appears on free-text fields only', () => {
  assert.equal(d.dictatable({ tagName: 'TEXTAREA' }), true)
  assert.equal(d.dictatable({ tagName: 'INPUT', type: 'text' }), true)
  assert.equal(d.dictatable({ tagName: 'INPUT', type: 'search' }), true)
  for (const type of ['password', 'email', 'number', 'date', 'tel']) assert.equal(d.dictatable({ tagName: 'INPUT', type }), false, type)
  assert.equal(d.dictatable({ tagName: 'INPUT', type: 'text', readOnly: true }), false)
  assert.equal(d.dictatable({ tagName: 'INPUT', type: 'text', dataset: { noVoice: '' } }), false)
  assert.equal(d.dictatable(null), false)
})

test('words land at the cursor with spaces, capital at the start, within maxLength', () => {
  assert.deepEqual(d.insertWords('', 0, 0, ' шпаклювання стін '), { value: 'Шпаклювання стін', cursor: 16 })
  assert.equal(d.insertWords('Плитка', 6, 6, 'у ванній').value, 'Плитка у ванній')
  assert.equal(d.insertWords('Плитка, кухня', 6, 6, 'ванна').value, 'Плитка ванна, кухня')
  assert.equal(d.insertWords('abc', 3, 3, 'defgh', 6).value, 'abc de')
  assert.equal(d.insertWords('abc', 3, 3, '   ').value, 'abc')
})

test('server: dictate returns only the words, with the trade hint in the screen language', async () => {
  const seen = []
  const h = createVoiceHandler({ isOwner: async (t, id) => t === 'ok' && id === '11111111-2222-4333-8444-555555555555',
    ai: { transcribe: async (a, n, prompt) => { seen.push(prompt); return 'štukování stěn' }, extract: async () => { throw new Error('must not extract') } } })
  const fd = () => { const f = new FormData(); f.append('tenantId', '11111111-2222-4333-8444-555555555555'); f.append('mode', 'dictate'); f.append('lang', 'cz'); f.append('audio', new File([new Uint8Array(10)], 'v.webm', { type: 'audio/webm' })); return f }
  const r = await h(new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer ok' }, body: fd() }))
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { text: 'štukování stěn' })
  assert.equal(seen[0], DICTATE_PROMPT.cz)
  assert.equal((await h(new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer no' }, body: fd() }))).status, 403)
})

test('one Dictation for the whole owner app; it opts out of passwords and keeps React fields in sync', () => {
  const dash = readFileSync(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  assert.equal((dash.match(/<Dictation /g) ?? []).length, 1)
  const c = readFileSync(new URL('../src/shared/ui/Dictation.tsx', import.meta.url), 'utf8')
  assert.match(c, /focusin/); assert.match(c, /dispatchEvent\(new Event\('input'/); assert.match(c, /mode', 'dictate'/); assert.match(c, /onPointerDown=\{e => e\.preventDefault\(\)\}/)
})
