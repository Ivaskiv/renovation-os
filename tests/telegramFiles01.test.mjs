import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleFile, handleFileCallback, receiptFromModel, receiptRequest } from '../supabase/functions/telegram-bot/files.ts'
import { formatEvent } from '../supabase/functions/telegram-bot/core.ts'

const P = [{ id: 'p1', name: 'Kralupy 2' }, { id: 'p2', name: 'Byt Čakovice' }]
function deps(o = {}) {
  const log = { saved: [], uploads: [], removed: [], drafts: new Map() }
  const d = {
    sender: async () => ('sender' in o ? o.sender : { role: 'worker', tenant_id: 't', member_id: 'm', name: 'Ігор', projects: P }),
    getDraft: async chat => log.drafts.get(chat) ?? null,
    saveDraft: async (chat, _t, f) => { log.drafts.set(chat, f) },
    clearDraft: async chat => { log.drafts.delete(chat) },
    download: async () => new Blob(['x'.repeat(10)]),
    upload: async (path) => { log.uploads.push(path) },
    remove: async path => { log.removed.push(path) },
    save: async (_c, a) => { log.saved.push(a); return o.save ?? { status: 'ok', project: P.find(p => p.id === a.project)?.name } },
    readReceipt: async () => o.receipt ?? { amount_cents: 123400, vendor: 'OBI', date: '2026-12-28' },
    uuid: () => 'u1',
  }
  return { d, log }
}

test('photo → kind → object → stored in the object folder; nothing stored before the object is chosen', async () => {
  const { d, log } = deps()
  const r1 = await handleFile(d, 7, { fileId: 'F', mime: 'image/jpeg', size: 1000, caption: '' })
  assert.equal(r1[0].text, 'Що це?'); assert.equal(log.uploads.length, 0)
  const r2 = await handleFileCallback(d, 7, 'f:photo')
  assert.match(r2[0].text, /з якого об'єкта/); assert.equal(r2[0].extra.reply_markup.inline_keyboard[1][0].callback_data, 'f:p:1')
  const r3 = await handleFileCallback(d, 7, 'f:p:1')
  assert.deepEqual(log.uploads, ['t/p2/photo-u1.jpg']); assert.match(r3[0].text, /Фото збережено: «Byt Čakovice»/)
  assert.equal(log.drafts.size, 0)
})

test('a receipt with «чек» in the caption skips the question; one object skips the object question; AI amount shown', async () => {
  const { d, log } = deps({ sender: { role: 'owner', tenant_id: 't', member_id: null, name: 'Firma', projects: [P[0]] } })
  const r = await handleFile(d, 7, { fileId: 'F', mime: 'image/jpeg', size: 1, caption: 'чек з OBI' })
  assert.deepEqual(log.uploads, ['t/p1/receipt-u1.jpg'])
  assert.deepEqual(log.saved[0].receipt, { amount_cents: 123400, vendor: 'OBI', date: '2026-12-28' })
  assert.match(r[0].text, /1\s234 Kč · OBI · 28\. 12\.\n/); assert.match(r[0].text, /«Звітність» → «Чеки»/)
})

test('unknown chat, wrong type, big file and no objects are answered without storing', async () => {
  assert.equal(await handleFile(deps({ sender: null }).d, 1, { fileId: 'F', mime: 'image/jpeg', size: 1, caption: '' }), null)
  assert.match((await handleFile(deps().d, 1, { fileId: 'F', mime: 'video/mp4', size: 1, caption: '' }))[0].text, /JPG, PNG/)
  assert.match((await handleFile(deps().d, 1, { fileId: 'F', mime: 'image/jpeg', size: 11e6, caption: '' }))[0].text, /10 МБ/)
  assert.match((await handleFile(deps({ sender: { role: 'worker', tenant_id: 't', member_id: 'm', name: 'I', projects: [] } }).d, 1, { fileId: 'F', mime: 'image/jpeg', size: 1, caption: '' }))[0].text, /не призначені/)
})

test('the database refusing the object removes the uploaded file', async () => {
  const { d, log } = deps({ save: { status: 'invalid' } })
  await handleFile(d, 7, { fileId: 'F', mime: 'image/jpeg', size: 1, caption: '' }); await handleFileCallback(d, 7, 'f:photo')
  const r = await handleFileCallback(d, 7, 'f:p:0')
  assert.deepEqual(log.removed, ['t/p1/photo-u1.jpg']); assert.match(r[0].text, /недоступний/)
})

test('receipt AI: request asks for structured output with the image; answer is cleaned', () => {
  const req = receiptRequest('m', 'data:image/jpeg;base64,AA')
  assert.equal(req.input[0].content[1].type, 'input_image'); assert.equal(req.text.format.type, 'json_schema')
  assert.deepEqual(receiptFromModel({ total_czk: 1234.5, vendor: ' OBI ', date: '2026-12-28' }), { amount_cents: 123450, vendor: 'OBI', date: '2026-12-28' })
  assert.deepEqual(receiptFromModel({ total_czk: -1, vendor: '', date: '28.12.' }), { amount_cents: null, vendor: null, date: null })
})

test('owner messages for a worker receipt and a portal signature', () => {
  assert.match(formatEvent('receipt.added', { name: 'Kralupy 2', by: 'Ігор', amount_cents: 50000, vendor: 'Hornbach' }), /Ігор надіслав чек на 500 Kč \(Hornbach\)/)
  assert.match(formatEvent('handover.signed', { name: 'Kralupy 2', by: 'Jan', number: 1 }), /підписав протокол здачі №1/)
})

test('migration: service role only, the save re-checks sender and object folder', () => {
  const sql = readFileSync('supabase/migrations/20261228240000_telegram_files.sql', 'utf8')
  assert.match(sql, /to service_role;\s*$/); assert.doesNotMatch(sql, /to (anon|authenticated)/)
  assert.match(sql, /e->>'id' = p_project::text/); assert.match(sql, /p_path not like v_tenant::text/)
})
