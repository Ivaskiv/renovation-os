import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { allOk, checkTranslation, codesOf, numbersOf } from '../supabase/functions/_shared/translateCheck.ts'
import { handleClientCallback, handleClientText, parseClientMsg, waLink } from '../supabase/functions/telegram-bot/clientMsg.ts'
import { estimatePdfHtml, pdfGroups } from '../src/domain/estimatePdf.ts'

const UA = 'Завтра о 8:00 приїде електрик Роман, потрібен доступ до щитка. Додаткова робота D1 — 15 000 Kč.'
const CZ = 'Zítra v 8:00 přijede elektrikář Roman, potřebujeme přístup k rozvaděči. Vícepráce D1 — 15 000 Kč.'
const BACK = 'Завтра о 8:00 приїде електрик Роман, потрібен доступ до розподільника. Додаткова робота D1 — 15 000 Kč.'

test('numbers, codes and trade terms must survive the translation', () => {
  assert.deepEqual(numbersOf('15 000,50 Kč о 8:00'), [0, 8, 50, 15000])
  assert.deepEqual(codesOf('Доповнення Д1 і D2'), ['D1', 'D2'])
  const good = checkTranslation(UA, CZ, BACK, 'cz')
  assert.ok(allOk(good), JSON.stringify(good))
  const wrongSum = checkTranslation(UA, CZ.replace('15 000', '1 500'), BACK, 'cz')
  assert.equal(wrongSum.find(c => c.key === 'numbers').ok, false)
  const wrongTerm = checkTranslation(UA, CZ.replace('rozvaděči', 'štítku'), BACK, 'cz')
  assert.equal(wrongTerm.find(c => c.key === 'terms').ok, false)
  const cyr = checkTranslation(UA, CZ + ' Роман', BACK, 'cz')
  assert.equal(cyr.find(c => c.key === 'script').ok, false)
  assert.equal(allOk(checkTranslation(UA, '', '', 'cz')), false)
})

test('«Замовнику: …» starts a message; the WhatsApp link carries the translated text', () => {
  assert.equal(parseClientMsg('Замовнику: завтра о 8'), 'завтра о 8')
  assert.equal(parseClientMsg('замовнику, приїдемо в понеділок'), 'приїдемо в понеділок')
  assert.equal(parseClientMsg('Додай працівника Ігор'), null)
  assert.equal(waLink('+420 777 123 456, jan@x.cz', 'Dobrý den'), 'https://wa.me/420777123456?text=Dobr%C3%BD%20den')
  assert.equal(waLink('', 'x'), null)
})

function deps(over = {}) {
  const calls = []
  let draft = null
  const d = {
    projects: async () => [{ id: '3a07bbe6-92f9-430c-ac48-14f707877238', name: 'Пілот', customer: 'Jan Novák', phone: '+420777123456', lang: 'cz' }],
    draftPut: async (c, b) => { draft = b }, draftTake: async () => { const x = draft; draft = null; return x },
    translate: async () => ({ text: CZ, back: BACK }),
    save: async (...a) => { calls.push(['save', ...a.slice(1)]); return { status: 'ok', id: '11111111-1111-4111-8111-111111111111' } },
    send: async (c, id) => { calls.push(['send', id]); return { status: 'ok', project: 'Пілот', phone: '+420777123456', text: CZ, lang: 'cz' } },
    incoming: async () => ({ status: 'ok', text: 'Dobře, budu doma.', project: 'Пілот', customer: 'Jan Novák' }), ...over }
  return { d, calls }
}

test('nothing is sent before «Надіслати»; a failed check offers only «Надіслати все одно»', async () => {
  const { d, calls } = deps()
  const [card] = await handleClientText(d, 1, UA)
  assert.match(card.text, /Zítra v 8:00/)
  assert.equal(card.extra.reply_markup.inline_keyboard[0][0].text, '✅ Надіслати')
  assert.ok(!calls.some(c => c[0] === 'send'))
  const sent = await handleClientCallback(d, 1, card.extra.reply_markup.inline_keyboard[0][0].callback_data)
  assert.match(sent[0].text, /Надіслано/)
  assert.match(sent[0].extra.reply_markup.inline_keyboard[0][0].url, /^https:\/\/wa\.me\/420777123456/)
  const bad = deps({ translate: async () => ({ text: CZ.replace('15 000', '150'), back: BACK }) })
  const [warn] = await handleClientText(bad.d, 1, UA)
  assert.equal(warn.extra.reply_markup.inline_keyboard[0][0].text, '⚠️ Надіслати все одно')
  assert.match(warn.text, /✕ Числа не збігаються/)
})

test('a Ukrainian customer gets the owner\'s words as they are; several objects → the bot asks which', async () => {
  const ua = deps({ projects: async () => [{ id: '3a07bbe6-92f9-430c-ac48-14f707877238', name: 'Пілот', customer: null, phone: null, lang: 'ua' }], translate: async () => { throw new Error('no') } })
  const [card] = await handleClientText(ua.d, 1, 'Завтра приїдемо')
  assert.match(card.text, /Завтра приїдемо/)
  const two = deps({ projects: async () => [{ id: '3a07bbe6-92f9-430c-ac48-14f707877238', name: 'A', customer: null, phone: null, lang: 'cz' }, { id: '5c1014b6-c253-4750-97ee-3fb54e3ee35d', name: 'B', customer: null, phone: null, lang: 'cz' }] })
  const [ask] = await handleClientText(two.d, 1, UA)
  assert.equal(ask.text, 'Якому замовнику?')
  const [after] = await handleClientCallback(two.d, 1, ask.extra.reply_markup.inline_keyboard[1][0].callback_data)
  assert.match(after.text, /«B»/)
  const [tr] = await handleClientCallback(two.d, 1, 'k:t:11111111-1111-4111-8111-111111111111')
  assert.match(tr.text, /Оригінал: Dobře, budu doma\./)
})

test('estimate PDF: owner\'s Excel layout, no empty rows, lump sums as kpl, Czech for the customer', () => {
  const groups = [{ id: 'g1', name: 'Електрика', rows: [{ id: 'a', name: 'Штроблення під кабель', qty: '180', unit: 'м.п.', price: '90' }, { id: 'b', name: '', qty: '', unit: '', price: '' },
    { id: 'c', name: 'Вихідна ревізія', qty: '', unit: 'паушально', price: '6500' }] }, { id: 'g2', name: 'Порожня', rows: [] }]
  const g = pdfGroups(groups, 'cz')
  assert.equal(g.length, 1)
  assert.equal(g[0].lines.length, 2)
  assert.equal(g[0].cents, 2270000)
  assert.equal(g[0].lines[1].unit, 'kpl')
  const html = estimatePdfHtml({ lang: 'cz', project: 'Pilot', customer: 'Jan Novák', address: 'Praha 9', version: 1, date: '2027-01-01', company: null, groups, addenda: [{ code: 'D1', title: 'Nový přívod', cents: 1500000 }] })
  assert.match(html, /Rozpočet · verze 1/)
  assert.match(html, /Celkem včetně dodatků bez DPH/)
  assert.match(html, /37\u00a0700,00\u00a0Kč/)
})

test('the portal shows the customer\'s language and the conversation; the bot and portal are wired', () => {
  const sql = readFileSync('supabase/migrations/20270101190000_client_lang.sql', 'utf8')
  assert.match(sql, /'client_lang', p\.client_lang/)
  assert.match(sql, /'messages', coalesce/)
  assert.match(sql, /k:t:/)
  assert.match(readFileSync('supabase/functions/portal/core.ts', 'utf8'), /portal_message/)
  assert.match(readFileSync('supabase/functions/telegram-bot/voice.ts', 'utf8'), /parseClientMsg\(text\)/)
  assert.match(readFileSync('src/features/portal/PortalPage.tsx', 'utf8'), /v\.client_lang/)
})
