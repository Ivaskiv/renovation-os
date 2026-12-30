import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createHandler, parse, commandRequest, COMMAND_SCHEMA } from '../supabase/functions/assistant/core.ts'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const c = await vite.ssrLoadModule('/src/domain/ruletkaCommand.ts')
const a = await vite.ssrLoadModule('/src/domain/assistantFacts.ts')
await vite.close()

test('commands start with an action word, in Ukrainian or Czech; questions do not', () => {
  for (const t of ['Додай об’єкт Квартира Прага 9', 'додати Петра, плиточник', 'Створи ставбу', 'Přidej Petra, obkladač', 'vytvoř stavbu Byt']) assert.equal(c.isCommand(t), true, t)
  for (const t of ['Кому й скільки треба заплатити?', 'Де я заробляю найбільше?', 'Додаткові матеріали — що це?', 'Přidejte... no', 'Proč je stavba v mínusu?']) assert.equal(c.isCommand(t), false, t)
})

test('server answer → a card to check; nothing else becomes an action', () => {
  assert.deepEqual(c.readCommand({ intent: 'add_project', project: { name: ' Квартира Прага 9 ', customer: 'Novák', address: null }, worker: { name: null, trade: null, rate_czk: null, phone: null } }),
    { kind: 'project', name: 'Квартира Прага 9', customer: 'Novák', address: '' })
  assert.deepEqual(c.readCommand({ intent: 'add_worker', project: {}, worker: { name: 'Петро', trade: 'плиточник', rate_czk: 250, phone: null } }),
    { kind: 'worker', name: 'Петро', trade: 'плиточник', rate: '250', phone: '' })
  assert.equal(c.readCommand({ intent: 'add_worker', worker: { name: 'X', rate_czk: 99999 } }).rate, '', 'absurd rate dropped')
  assert.equal(c.readCommand({ intent: 'other' }), null); assert.equal(c.readCommand({ intent: 'add_project', project: { name: '' } }), null); assert.equal(c.readCommand(null), null)
  assert.deepEqual(c.workerFields({ kind: 'worker', name: 'Petr', trade: '', rate: '250,5', phone: '' }), { name: 'Petr', trade: null, phone: null, hourly_rate_cents: 25050, speed: 1 })
  assert.equal(c.workerFields({ kind: 'worker', name: 'Petr', trade: '', rate: '0', phone: '' }), null)
})

test('server: command mode needs no facts, uses a strict schema and never writes', async () => {
  const req = a.assistantRequest('Додай Петра', {}, 'ua', [], 'command')
  assert.equal(parse(req).mode, 'command')
  assert.equal(parse({ question: 'Де?', facts: null, lang: 'ua', history: [] }), null, 'questions still need facts')
  const r = commandRequest('m', 'x'.repeat(900))
  assert.equal(r.text.format.strict, true); assert.equal(r.input[0].content.length, 500); assert.equal(r.store, false)
  assert.deepEqual(COMMAND_SCHEMA.properties.intent.enum, ['add_project', 'add_worker', 'other'])
  const h = createHandler({ configured: true, authenticate: async () => 'u', limit: async () => ({ allowed: true, retryAfter: 0 }), ask: async () => { throw new Error('not here') },
    command: async t => ({ intent: 'add_worker', worker: { name: t }, project: {} }) })
  const res = await h(new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify(req) }))
  assert.equal(res.status, 200); assert.equal((await res.json()).command.intent, 'add_worker')
})

test('the chat confirms on a card before saving, through the same write paths', () => {
  const chat = readFileSync(new URL('../src/features/assistant/AssistantChat.tsx', import.meta.url), 'utf8')
  assert.match(chat, /if \(cmd\) setCard\(\{ q, cmd \}\)/)
  const card = readFileSync(new URL('../src/features/assistant/CommandCard.tsx', import.meta.url), 'utf8')
  assert.match(card, /'crew_add_member'/); assert.match(card, /from\('projects'\)/); assert.match(card, /type="submit"/)
})
