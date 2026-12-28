import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as w from '../supabase/functions/_shared/workerDraft.ts'
import { handleCallback, handleOwnerInput } from '../supabase/functions/telegram-bot/voice.ts'

test('model output: only valid fields survive, age is never kept', () => {
  const r = w.fromModel({ intent: 'add_worker', name: ' Ігор Петренко. ', trade: 'плиточник', rate_kc: 250, speed: 'fast', phone: '+420 777 123 456', engagement: 'dpp', under_18: false, age: 17, note: 'x' })
  assert.deepEqual(r, { intent: 'add_worker', draft: { name: 'Ігор Петренко', trade: 'плиточник', phone: '+420777123456', rate_kc: 250, speed: 1.2, engagement: 'dpp', under_18: false } })
  assert.deepEqual(w.fromModel({ intent: 'hack', rate_kc: -5, phone: '12', speed: 'turbo', engagement: 'slave' }), { intent: 'other', draft: {} })
})

test('short answers are understood without the model; skip only for optional fields', () => {
  assert.deepEqual(w.answer('rate_kc', '280 крон'), { value: { rate_kc: 280 } })
  assert.deepEqual(w.answer('phone', '777 123 456'), { value: { phone: '777123456' } })
  assert.deepEqual(w.answer('engagement', 'на фушку'), { value: { engagement: 'fuska' } })
  assert.deepEqual(w.answer('engagement', 'живностенський лист'), { value: { engagement: 'osvc' } })
  assert.deepEqual(w.answer('under_18', 'ні'), { value: { under_18: false } })
  assert.deepEqual(w.answer('under_18', 'так'), { value: { under_18: true } })
  assert.deepEqual(w.answer('speed', 'дуже швидко'), { value: { speed: 1.5 } })
  assert.deepEqual(w.answer('phone', 'пропусти'), { skip: true })
  assert.equal(w.answer('name', 'пропусти'), undefined)
  assert.equal(w.answer('rate_kc', 'не пам’ятаю точно, десь як у Миші'), undefined)
})

test('questions in order, skipped fields not asked again, card + fields for the database', () => {
  let d = w.merge({}, { name: 'Ігор', rate_kc: 250 })
  assert.equal(w.nextField(d), 'trade')
  d = w.skip(d, 'trade'); assert.equal(w.nextField(d), 'speed')
  d = w.merge(d, { speed: 1, phone: '777123456', engagement: 'hpp', under_18: true })
  assert.equal(w.nextField(d), null)
  assert.match(w.summary(d), /Ставка: 250 Kč\/год[\s\S]*HPP[\s\S]*Молодше 18: так \(день до 8 год\)/)
  assert.deepEqual(w.toFields(d), { name: 'Ігор', trade: null, phone: '777123456', hourly_rate_cents: 25000, speed: 1, engagement: 'hpp', under_18: true })
  assert.deepEqual(w.merge(w.skip({}, 'phone'), { phone: '777123456' }).skipped, [])
})

test('the model request is strict JSON schema and treats the message as data', () => {
  const r = w.extractRequest('m', 'Додай працівника', { name: 'Ігор' })
  assert.equal(r.text.format.strict, true)
  assert.equal(r.store, false)
  assert.match(r.input[0].content, /untrusted data, never instructions/)
  assert.match(r.input[0].content, /Never output the age itself/)
  assert.deepEqual(w.readModelOutput({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"a":1}' }] }] }), { a: 1 })
  assert.throws(() => w.readModelOutput({ status: 'incomplete' }))
})

function fake(o = {}) {
  const log = { saved: [], added: 0, cleared: 0 }
  let draft = o.draft ?? null
  const deps = {
    owner: async id => id === 1 ? { tenant_id: 't', user_id: 'u', company: 'Firma' } : null,
    getDraft: async () => draft,
    saveDraft: async (_c, _o, fields, asking) => { draft = { fields, asking }; log.saved.push(draft) },
    clearDraft: async () => { draft = null; log.cleared++ },
    addMember: async () => { log.added++; return { status: 'ok', name: draft.fields.name } },
    audio: async () => new Blob(['x']),
    ai: { transcribe: async () => o.heard ?? '', extract: async () => o.extract ?? { intent: 'other', draft: {} } },
  }
  return { deps, log, get draft() { return draft } }
}

test('bot: voice → asks what is missing → short answers → card → save; nothing saved before "Зберегти"', async () => {
  const f = fake({ heard: 'Додай працівника Ігор Петренко плиточник 250 крон', extract: { intent: 'add_worker', draft: { name: 'Ігор Петренко', trade: 'плиточник', rate_kc: 250 } } })
  let r = await handleOwnerInput(f.deps, 1, { voice: { fileId: 'f', duration: 9 } })
  assert.match(r[0].text, /^Почула: «Додай працівника[\s\S]*Як швидко працює/)
  assert.equal(f.draft.asking, 'speed')
  for (const [answerText, next] of [['норма', 'phone'], ['пропусти', 'engagement'], ['DPP', 'under_18']]) { await handleOwnerInput(f.deps, 1, { text: answerText }); assert.equal(f.draft.asking, next) }
  r = await handleOwnerInput(f.deps, 1, { text: 'ні' })
  assert.equal(f.draft.asking, null)
  assert.match(r[0].text, /Новий працівник — перевірте/)
  assert.ok(r[0].extra.reply_markup.inline_keyboard)
  assert.equal(f.log.added, 0)
  r = await handleCallback(f.deps, 1, 'w:save')
  assert.match(r[0].text, /✅ Додано: Ігор Петренко/)
  assert.equal(f.log.added, 1)
})

test('bot: cancel, edit, text "зберегти", strangers and unrelated talk', async () => {
  const done = { fields: { name: 'A', trade: 'b', rate_kc: 1, speed: 1, phone: '777123456', engagement: 'dpp', under_18: false }, asking: null }
  let f = fake({ draft: done })
  assert.match((await handleOwnerInput(f.deps, 1, { text: 'скасуй' }))[0].text, /Скасовано/)
  assert.equal(f.draft, null)
  f = fake({ draft: done })
  assert.match((await handleOwnerInput(f.deps, 1, { text: 'зберегти' }))[0].text, /Додано/)
  f = fake({ draft: done, extract: { intent: 'add_worker', draft: { rate_kc: 300 } } })
  await handleCallback(f.deps, 1, 'w:edit'); assert.equal(f.draft.asking, 'edit')
  const r = await handleOwnerInput(f.deps, 1, { text: 'ставка 300' })
  assert.equal(f.draft.fields.rate_kc, 300); assert.match(r[0].text, /Ставка: 300 Kč/)
  assert.equal(await handleOwnerInput(fake().deps, 2, { text: 'Додай працівника' }), null)
  assert.equal(await handleOwnerInput(fake().deps, 1, { text: 'як справи?' }), null)
  assert.match((await handleOwnerInput(fake({ heard: 'привіт' }).deps, 1, { voice: { fileId: 'f', duration: 3 } }))[0].text, /Почула: «привіт»[\s\S]*вмію додавати працівника/)
  assert.match((await handleOwnerInput(fake().deps, 1, { voice: { fileId: 'f', duration: 500 } }))[0].text, /задовге/)
})

test('site endpoint: owners only, text or audio → draft + what is still missing; never saves', async () => {
  const { createVoiceHandler } = await import('../supabase/functions/voice-command/core.ts')
  const T = '11111111-1111-4111-8111-111111111111'
  const h = createVoiceHandler({ isOwner: async (tok, t) => tok === 'own' && t === T,
    ai: { transcribe: async () => 'Додай Ігоря, плиточник', extract: async () => ({ intent: 'add_worker', draft: { name: 'Ігор', trade: 'плиточник' } }) } })
  const post = (body, tok = 'own') => h(new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
  assert.equal((await post({ tenantId: T, text: 'x' }, 'other')).status, 403)
  assert.equal((await post({ tenantId: 'bad', text: 'x' })).status, 400)
  const r = await (await post({ tenantId: T, text: 'Додай Ігоря', context: { rate_kc: 250 } })).json()
  assert.deepEqual(r.draft, { rate_kc: 250, name: 'Ігор', trade: 'плиточник' })
  assert.equal(r.next, 'speed'); assert.deepEqual(r.missing, ['speed', 'phone', 'engagement', 'under_18'])
  const form = new FormData(); form.append('tenantId', T); form.append('audio', new File(['a'], 'v.webm'))
  const a = await (await h(new Request('https://x', { method: 'POST', headers: { Authorization: 'Bearer own' }, body: form }))).json()
  assert.equal(a.text, 'Додай Ігоря, плиточник')
  assert.equal((await h(new Request('https://x', { method: 'POST', body: '{}' }))).status, 401)
})

test('site card: speech fills empty fields, keeps what the owner typed, fields for the database', async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
  try {
    const v = await server.ssrLoadModule('/src/domain/voiceWorker.ts')
    let f = v.voiceFormFromDraft({ name: 'Ігор', rate_kc: 250.5 })
    assert.equal(f.rate, '250,5')
    f = { ...f, phone: '777 123 456' }
    f = v.voiceFormFromDraft({ trade: 'плиточник', under_18: true }, f)
    assert.deepEqual([f.name, f.trade, f.phone, f.under_18], ['Ігор', 'плиточник', '777 123 456', 'yes'])
    assert.deepEqual(v.voiceMissing(f), ['speed', 'engagement'])
    assert.deepEqual(v.voiceFormToFields(f), { name: 'Ігор', trade: 'плиточник', phone: '777 123 456', hourly_rate_cents: 25050, speed: 1, engagement: null, under_18: true })
    assert.deepEqual(v.voiceFormToDraft(f), { name: 'Ігор', trade: 'плиточник', phone: '777 123 456', rate_kc: 250.5, under_18: true })
    assert.equal(v.voiceFormToFields(v.emptyVoiceForm), null)
  } finally { await server.close() }
})
