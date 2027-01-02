import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleOfferCallback, handleOfferText, parseEdit, scopeText } from '../supabase/functions/telegram-bot/offerBot.ts'
import { linesFromEstimate, linesTotal, offerStage, withSubcontractLabor } from '../src/domain/subOffer.ts'

const SUB = '5c1014b6-c253-4750-97ee-3fb54e3ee35d', CH = '11111111-1111-4111-8111-111111111111'

test('the subcontractor writes a change in plain words', () => {
  assert.deepEqual(parseEdit('+ Розетки додаткові 20 шт 150'), { kind: 'add', line: null, description: 'Розетки додаткові', quantity: 20, unit: 'шт', rate: 15000 })
  assert.deepEqual(parseEdit('3: 80 шт 140'), { kind: 'change', line: 3, description: null, quantity: 80, unit: 'шт', rate: 14000 })
  assert.deepEqual(parseEdit('3 ціна 140'), { kind: 'change', line: 3, description: null, quantity: null, unit: null, rate: 14000 })
  assert.deepEqual(parseEdit('5: 300 м'), { kind: 'change', line: 5, description: null, quantity: 300, unit: 'м', rate: null })
  assert.deepEqual(parseEdit('- 5'), { kind: 'remove', line: 5, description: null, quantity: null, unit: null, rate: null })
  assert.equal(parseEdit('привіт'), null)
  assert.equal(parseEdit('+ Кабель 20 кілометрів 150'), null)
})

test('his lines come from the estimate at his share; the stage follows the offer', () => {
  const lines = linesFromEstimate([{ stableId: 'a', description: 'Штроблення', quantity: '180', unit: 'м', rate: '90' }, { stableId: 'b', description: 'Щит', quantity: '', unit: 'паушально', rate: '14000' }, { description: '' }], 0.7)
  assert.equal(lines.length, 2)
  assert.equal(lines[0].rate_cents, 6300)
  assert.equal(lines[1].unit, 'паушально')
  assert.equal(linesTotal(lines), 180 * 6300 + 980000)
  const now = Date.parse('2027-01-05T12:00:00Z')
  assert.equal(offerStage({ status: 'sent', offer_state: 'offered', offer_sent_at: '2027-01-02T12:00:00Z', visit_on: null, visit_confirmed: false }, now), 'stale')
  assert.equal(offerStage({ status: 'sent', offer_state: 'visit', offer_sent_at: '2027-01-05T11:00:00Z', visit_on: '2027-01-07', visit_confirmed: false }, now), 'visit')
  assert.equal(offerStage({ status: 'sent', offer_state: 'declined', offer_sent_at: null, visit_on: null, visit_confirmed: false }, now), 'declined')
})

function deps(over = {}) {
  const calls = []
  let st = null
  const view = { status: 'ok', id: SUB, title: 'Elektro', project: 'ПІЛОТ', address: 'Praha 9', start: '2027-01-13', state: 'offered', sc_status: 'sent', price: 6000000, version: 1, sub_ok: false, owner_ok: false, visit_on: null, visit_confirmed: false, pending: 0,
    lines: [{ n: 1, description: 'Штроблення', quantity: 180, unit: 'м', rate: 6300 }], milestones: [{ title: 'Demontáž', due: '2027-01-20', price: 1200000 }] }
  const d = {
    view: async () => view, answer: async (c, s, yes) => { calls.push(['answer', yes]); return { status: 'ok' } }, visit: async (c, s, day) => { calls.push(['visit', day]); return { status: 'ok' } },
    change: async (c, s, e) => { calls.push(['change', e.kind, e.line]); return { status: 'ok' } }, decide: async () => ({ status: 'accepted', price: 6100000, version: 2 }),
    ok: async () => ({ status: 'ok' }), state: async (c, s) => { st = s }, take: async () => { const x = st; st = null; return x },
    ownerChange: async () => ({ status: 'accepted', price: 6100000, version: 2 }), ownerOk: async () => ({ status: 'agreed' }), ownerVisit: async () => ({ status: 'ok', day: '2027-01-07' }),
    today: () => '2027-01-02', ...over }
  return { d, calls }
}

test('offer → interested → day → change → agree, all in the bot', async () => {
  const { d, calls } = deps()
  const [w] = await handleOfferCallback(d, 1, 'j:w:' + SUB)
  assert.match(w.text, /Штроблення — 180 м × 63\sKč/)
  assert.doesNotMatch(w.text, /90\sKč/)          // never the customer's price
  const [y] = await handleOfferCallback(d, 1, 'j:y:' + SUB)
  const dayBtn = y.extra.reply_markup.inline_keyboard[0][0]
  assert.match(dayBtn.callback_data, new RegExp('^j:v:' + SUB + ':20270104$'))   // Sunday 3.1. skipped
  assert.ok(dayBtn.callback_data.length <= 64)
  const [v] = await handleOfferCallback(d, 1, dayBtn.callback_data)
  assert.match(v.text, /04\.01\./)
  await handleOfferCallback(d, 1, 'j:e:' + SUB)
  const [e] = await handleOfferText(d, 1, '+ Розетки 20 шт 150')
  assert.match(e.text, /передано власнику/)
  assert.deepEqual(calls.find(c => c[0] === 'change'), ['change', 'add', null])
  assert.equal(await handleOfferText(deps().d, 1, 'просто текст'), null)   // not editing → the rest of the bot answers
  const [own] = await handleOfferCallback(d, 2, 'o:ca:' + CH)
  assert.match(own.text, /прийнято/)
  const [agreed] = await handleOfferCallback(d, 2, 'o:sa:' + SUB)
  assert.match(agreed.text, /Погоджено обома/)
  assert.match(scopeText({ ...(await d.view()), sub_ok: true }), /ви погодили/)
})

test('the database keeps the rules: own prices only, both versions, start after the customer', () => {
  const sql = readFileSync('supabase/migrations/20270101210000_sub_offer.sql', 'utf8')
  assert.match(sql, /subcontract_customer_not_approved/)
  assert.match(sql, /if c\.proposed_by = p_by then return .*'own'/)
  assert.match(sql, /s\.sub_ok_version = s\.scope_version and s\.owner_ok_version = s\.scope_version/)
  assert.doesNotMatch(sql.slice(sql.indexOf('telegram_offer_view'), sql.indexOf('telegram_offer_answer')), /project_working_estimates|customer_cents/)
  assert.match(readFileSync('supabase/functions/telegram-bot/core.ts', 'utf8'), /j:\[wyndveaxc\]/)
})

test('SUB-SCOPE: material purchase rows never go to the subcontractor', () => {
  const src = readFileSync(new URL('../src/features/objectScreen/SubcontractCard.tsx', import.meta.url), 'utf8')
  assert.match(src, /матеріал\|materiál\|закупівл\|nákup/)
})

test('SUB-OFFER: several edits in one message, bullets and «quotes» (the pasted help text)', async () => {
  const { parseEdits } = await import('../supabase/functions/telegram-bot/offerBot.ts')
  const pasted = 'додати: «+ Розетки додаткові 20 шт 150»\n• змінити рядок 3: «3: 80 шт 140» або «3 ціна 140»\n• прибрати рядок 5: «- 5»\nНомери рядків — у «📋 Мій кошторис».'
  const r = parseEdits(pasted)
  assert.deepEqual(r.edits.map(e => e.kind), ['add', 'change', 'remove'])
  assert.equal(r.edits[0].rate, 15000); assert.equal(r.edits[1].line, 3); assert.equal(r.edits[1].quantity, 80); assert.equal(r.edits[2].line, 5)
  assert.equal(r.bad.length, 1)
  assert.deepEqual(parseEdits('прибрати рядок 7; змінити рядок 2 ціна 90').edits.map(e => [e.kind, e.line]), [['remove', 7], ['change', 2]])
  assert.equal(parseEdits('+ Розетки 20 шт 150').edits.length, 1)
})

test('SUB-OFFER-02: a decided change carries buttons to both sides', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270101220000_sub_offer_buttons.sql', import.meta.url), 'utf8')
  assert.match(sql, /'j:a:' \|\| s\.id/); assert.match(sql, /'o:sa:' \|\| s\.id/); assert.match(sql, /Відкрити кошторис/)
})

test('SUB-OFFER-03: «погоджено обома» says what comes next, with buttons', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270101230000_sub_agreed_next.sql', import.meta.url), 'utf8')
  assert.match(sql, /Відкрити об’єкт/); assert.match(sql, /У кошторис замовника/); assert.match(sql, /'j:w:' \|\| s\.id/)
})

test('SUB-SYNC: worker fortnight fills work days up to each deadline; UA names match the bot', async () => {
  const { workerFortnight, MS_UA, msTitle } = await import('../src/domain/portal.ts')
  const bot = readFileSync(new URL('../supabase/functions/telegram-bot/subcontractBot.ts', import.meta.url), 'utf8')
  for (const [cz, ua] of Object.entries(MS_UA)) assert.ok(bot.includes(`'${cz}': '${ua}'`), cz)
  const ms = [{ title: 'Nové rozvody (kabely) ve všech místnostech', project: 'P', address: null, due: '2027-01-15', price_cents: 1, status: 'planned' }]
  const f = workerFortnight([], '2027-01-11', 7, ms)
  assert.equal(f[0].stage?.title, ms[0].title); assert.equal(f[4].due?.length, 1); assert.equal(f[5].stage, undefined)
  assert.equal(msTitle(ms[0].title, 'ua'), 'Нові кабелі в усіх кімнатах')
  const obj = readFileSync(new URL('../src/features/objectScreen/SubcontractOffer.tsx', import.meta.url), 'utf8')
  assert.match(obj, /'sync' : ''/)
})

test('SUB-LABOR: agreed subcontract becomes one labour cost row, kept equal to its price', () => {
  const doc = { rows: { work: [{ id: 3 }], labor: [], materials: [{ id: 7 }], transport: [], other: [] } }
  const a = withSubcontractLabor(doc, [{ id: 'x', title: 'Elektro', who: 'Віра', price_cents: 6040000 }])
  assert.equal(a.rows.labor.length, 1); assert.equal(a.rows.labor[0].rate, '60400'); assert.equal(a.rows.labor[0].id, 8); assert.equal(a.rows.labor[0].stableId, 'sc:x')
  assert.equal(withSubcontractLabor(a, [{ id: 'x', title: 'Elektro', who: 'Віра', price_cents: 6040000 }]), a)
  assert.equal(withSubcontractLabor(a, [{ id: 'x', title: 'Elektro', who: 'Віра', price_cents: 6100000 }]).rows.labor[0].rate, '61000')
})

test('SUB-CABINET: current milestone and money of the subcontractor', async () => {
  const { currentMilestone, subMoney } = await import('../src/domain/portal.ts')
  const ms = [{ title: 'A', due: '2027-01-07', status: 'accepted' }, { title: 'C', due: '2027-01-19', status: 'planned' }, { title: 'B', due: '2027-01-15', status: 'submitted' }]
  assert.equal(currentMilestone(ms).title, 'B')
  assert.deepEqual(subMoney([{ price_cents: 6040000, paid_cents: 1208000, invoiced_cents: 2114000 }]), { price: 6040000, paid: 1208000, invoiced: 2114000, left: 2718000 })
})

test('SUB-CABINET-02: the subcontractor page acts through the same checked RPCs as the bot', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270102100000_portal_sub_actions.sql', import.meta.url), 'utf8')
  assert.match(sql, /telegram_sc_submit\(v_chat, p_id\)/); assert.match(sql, /telegram_sc_extra\(v_chat/); assert.match(sql, /to service_role/)
  assert.match(readFileSync(new URL('../supabase/functions/portal/core.ts', import.meta.url), 'utf8'), /portal_sc_action/)
  assert.match(readFileSync(new URL('../src/features/portal/SubCabinet.tsx', import.meta.url), 'utf8'), /act\('ready', now\.id\)/)
})

test('SUB-INVOICE-PDF: Czech invoice page, draft vs signed, fields to fill before signing', async () => {
  const { scInvoiceHtml, missingForSign } = await import('../src/domain/scInvoice.ts')
  const doc = { number: '1', issued: '2027-01-02', due: '2027-01-16', amount_cents: 1208000, currency: 'CZK', vs: '1', item: 'Demontáž — PILOT', project: 'P', address: 'Praha',
    supplier: { name: 'Vira', ico: null, address: null, bank: '1/0100', vat: 'Není plátce DPH' }, buyer: { name: 'VIRASRO', ico: null, dic: null, address: '' } }
  assert.deepEqual(missingForSign(doc), ['ico', 'address'])
  const draft = scInvoiceHtml(doc, { at: null, by: null, hash: null }), signed = scInvoiceHtml(doc, { at: '2027-01-02T17:00:00Z', by: 'Vira', hash: 'ab12' })
  assert.match(draft, /NÁVRH/); assert.match(signed, /Elektronicky podepsáno/); assert.match(signed, /ab12/); assert.match(signed, /12\s080,00 Kč/)
  assert.doesNotMatch(signed, /[іїєґ]/i)
})

test('BOT-FORMAT: first line bold, blank line, escaped, amounts with a space', async () => {
  const { richText } = await import('../supabase/functions/telegram-bot/core.ts')
  assert.equal(richText('🔧 Віра <тест>\nЦіна: 8,000 Kč'), '<b>🔧 Віра &lt;тест&gt;</b>\n\nЦіна: 8\u00a0000 Kč')
  assert.equal(richText('Коротко.'), '<b>Коротко.</b>')
})

test('WAIT-01 + ADD-APPROVE: waiting items become tasks; the customer decides extra work on his page', async () => {
  const { waitingTasks } = await import('../src/domain/waiting.ts')
  const t = waitingTasks([{ kind: 'addendum_sent', project: 'P', projectId: 'x', code: 'D1', cents: 10400, since: '2026-12-30T10:00:00Z' }], '2027-01-02')
  assert.match(t[0].ua, /замовник ще не погодив D1 на 10\s400 Kč · 3 дн\. — нагадайте/); assert.equal(t[0].rank, 2)
  assert.match(readFileSync(new URL('../supabase/functions/portal/core.ts', import.meta.url), 'utf8'), /portal_addendum_decide/)
  assert.match(readFileSync(new URL('../src/features/portal/PortalPage.tsx', import.meta.url), 'utf8'), /<PortalAddenda/)
})

test('SIMPLE-02: fortnight groups identical stage days into one run', async () => {
  const { compactFortnight } = await import('../src/domain/portal.ts')
  const st = { title: 'X' }
  const runs = compactFortnight([
    { date: '2027-01-03', weekend: true, work: [] },
    { date: '2027-01-04', weekend: false, work: [], stage: st },
    { date: '2027-01-05', weekend: false, work: [], stage: st },
    { date: '2027-01-06', weekend: false, work: [], stage: st },
    { date: '2027-01-07', weekend: false, work: [], due: [st] },
  ])
  assert.deepEqual(runs.map(r => [r.from, r.to]), [['2027-01-03', '2027-01-03'], ['2027-01-04', '2027-01-06'], ['2027-01-07', '2027-01-07']])
})

test('SHIFT-01: sub can ask to move a deadline, owner decides, later stages move', () => {
  const sql = readFileSync('supabase/migrations/20270102170000_sub_deadline_shift.sql', 'utf8')
  assert.match(sql, /portal_sc_shift/); assert.match(sql, /owner_ms_shift/); assert.match(sql, /due_date \+ v_days/)
  assert.match(readFileSync('src/features/portal/SubCabinet.tsx', 'utf8'), /sc_shift/)
  assert.match(readFileSync('src/features/objectScreen/SubcontractCard.tsx', 'utf8'), /owner_ms_shift/)
  assert.match(readFileSync('supabase/functions/portal/core.ts', 'utf8'), /portal_sc_shift/)
})

test('I18N-02: names go to Latin, leftover text is queued for AI both ways', async () => {
  const { nameLatin, needs } = await import('../src/shared/i18n/autoTranslate.ts')
  assert.equal(nameLatin('Віра'), 'Vira'); assert.equal(nameLatin('Роман Іваськів'), 'Roman Ivaskiv'); assert.equal(nameLatin('Тестовий юзер'), null)
  assert.equal(needs('ПІЛОТ · Квартира 3+kk', 'cz'), true); assert.equal(needs('Testovací 12, 190 00 Praha 9', 'ua'), false)
  assert.equal(needs('Nový rozvaděč, jističe a proudové chrániče', 'ua'), true); assert.equal(needs('Jana Dvořáková', 'ua'), false)
})

test('BOT v26: owner decides a deadline shift in Telegram', () => {
  const bot = readFileSync('supabase/functions/telegram-bot/subcontractBot.ts', 'utf8')
  assert.match(bot, /p\[1\] === 'sh'/); assert.match(readFileSync('supabase/functions/telegram-bot/core.ts', 'utf8'), /sh\|sn/)
  assert.match(readFileSync('supabase/migrations/20270102190000_shift_buttons.sql', 'utf8'), /o:sh:/)
})
