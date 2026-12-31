import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleNext, nextKeyboard, packId, unpackId } from '../supabase/functions/telegram-bot/workerNext.ts'
import { handleCallback } from '../supabase/functions/telegram-bot/voice.ts'

/* BOT-WORKER-NEXT: after «✅ Додано» the owner puts the worker on an object and sends the invite, all in the bot. */
const M = '3f0b39da-37b1-442c-4f16-77c57d6d46c6', P = '224a17bd-212a-43d3-86b8-66d9366121d1'
const calls = []
const next = {
  objects: async () => ({ status: 'ok', objects: [{ id: P, name: 'brukivka' }] }),
  assign: async (c, m, p, s) => { calls.push([m, p, s]); return { status: 'ok', member: 'Ігор', project: 'brukivka', added: ['2026-12-31', '2027-01-04'], busy: 1, linked: false } },
  invite: async () => ({ status: 'ok', name: 'Ігор', code: 'abc' }),
  botLink: async s => 'https://t.me/RenovationOS_DevBot?start=' + s,
}
test('uuid packs into 22 chars and back; every callback stays ≤ 64 bytes', () => {
  assert.equal(packId(M).length, 22); assert.equal(unpackId(packId(M)), M)
  assert.ok(('w:a:' + packId(M) + ':' + packId(P) + ':2').length <= 64)
  assert.equal(unpackId('nope'), null)
})
test('after save: schedule and invite buttons', () => {
  const k = nextKeyboard(M, 'https://app')
  assert.match(k.inline_keyboard[0][0].callback_data, /^w:p:/); assert.match(k.inline_keyboard[1][0].callback_data, /^w:i:/)
})
test('object → days → assigned; not yet in the bot → invite button', async () => {
  const objs = await handleNext(next, 1, 'w:p:' + packId(M))
  const toObj = objs[0].extra.reply_markup.inline_keyboard[0][0].callback_data
  const days = await handleNext(next, 1, toObj)
  const five = days[0].extra.reply_markup.inline_keyboard[1][0].callback_data
  const done = await handleNext(next, 1, five)
  assert.deepEqual(calls.at(-1), [M, P, 'week'])
  assert.match(done[0].text, /31\.12, 04\.01/); assert.match(done[0].text, /запрошення/)
  assert.match(done[0].extra.reply_markup.inline_keyboard[0][0].callback_data, /^w:i:/)
})
test('invite: link to forward + share button; bot never writes first', async () => {
  const r = await handleNext(next, 1, 'w:i:' + packId(M))
  assert.match(r[1].text, /start=inv_abc/)
  assert.match(r[0].extra.reply_markup.inline_keyboard[0][0].url, /^https:\/\/t\.me\/share\/url/)
})
test('voice: next buttons work without a draft; save answer offers them', async () => {
  const deps = { owner: async () => ({ tenant_id: 't', user_id: 'u', company: 'C' }), getDraft: async () => ({ fields: { name: 'Ігор', trade: 'x', rate_kc: 250, speed: 1, phone: '777123456', engagement: 'DPP', under_18: false }, asking: null }),
    saveDraft: async () => {}, clearDraft: async () => {}, addMember: async () => ({ status: 'ok', id: M, name: 'Ігор' }), audio: async () => new Blob(), ai: {}, next, app: null }
  const saved = await handleCallback(deps, 1, 'w:save')
  assert.match(saved[0].text, /Додано: Ігор/)
  assert.ok(saved[0].extra.reply_markup.inline_keyboard.length >= 2)
  const r = await handleCallback({ ...deps, getDraft: async () => null }, 1, 'w:p:' + packId(M))
  assert.equal(r[0].text, 'На який об’єкт?')
})
test('core: welcome branch takes only its own buttons, so «✅ Зберегти» (w:save) reaches the card handler', () => {
  const core = readFileSync('supabase/functions/telegram-bot/core.ts', 'utf8')
  assert.match(core, /\['w:today', 'w:owner', 'w:worker'\]\.includes\(cq\.data\)/)
})
