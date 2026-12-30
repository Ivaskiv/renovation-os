import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { formatTasks, createNotifier } from '../supabase/functions/telegram-bot/core.ts'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const d = await vite.ssrLoadModule('/src/domain/dailyTasks.ts')
const wp = await vite.ssrLoadModule('/src/domain/workProfit.ts')
await vite.close()

const crew = { payroll: {
  'month_2026-12-01': { status: 'draft', owedTotal: 9000, workers: [{ name: 'Petr', form: 'form not chosen', hours: 8 }, { name: 'Oleh', form: 'OSVČ (invoices himself)', hours: 10 }] },
  'month_2026-11-01': { status: 'checked', owedTotal: 24500, workers: [] } },
  next7days: [], activeObjectsWithoutCrewNext7days: ['byt Čakovice'] }
const attention = [{ kind: 'overdue', projectId: 'p1', projectName: 'brukivka', invoice: '2026-003', cents: 1240000, days: 5 }, { kind: 'noPrice', projectId: 'p2', projectName: 'Ремонт 3кк' }]
const all = d.dailyTasks({ today: '2026-12-30', attention, crew, unbilled: ['brukivka'], noRate: ['brukivka'] })

test('one list from attention, payroll, crew and the month report — most urgent first', () => {
  assert.deepEqual(all.map(t => t.key), ['att:overdue:p1', 'pay:2026-11-01', 'crew:byt Čakovice', 'form:Petr', 'rate:brukivka', 'bill:2026-12:brukivka', 'att:noPrice:p2'])
  assert.match(all[1].ua, /Закрийте зарплати за листопад: ще 24 500 Kč/); assert.match(all[1].cz, /listopad/)
  assert.ok(!all.some(t => t.key === 'pay:2026-12-01'), 'the running month is not a task yet')
  assert.deepEqual(all[0].go, { project: 'p1' }); assert.deepEqual(all[1].go, { section: 'finance' }); assert.deepEqual(all[2].go, { section: 'shifts' })
})

test('at most five; «завтра» hides until the next day; old snoozes are dropped', () => {
  assert.equal(d.visibleTasks(all, {}, '2026-12-30').length, 5)
  const sn = { 'att:overdue:p1': d.tomorrow('2026-12-30') }
  assert.equal(d.visibleTasks(all, sn, '2026-12-30')[0].key, 'pay:2026-11-01')
  assert.equal(d.visibleTasks(all, sn, '2026-12-31')[0].key, 'att:overdue:p1', 'back the next day')
  assert.deepEqual(d.pruneSnoozes({ a: '2026-12-29', b: '2026-12-31' }, '2026-12-30'), { b: '2026-12-31' })
  assert.equal(d.tomorrow('2026-12-31'), '2027-01-01')
  assert.ok(JSON.stringify(d.taskSnapshot(all)).length < 8000)
})

test('done means gone: no data, no task', () => {
  assert.deepEqual(d.dailyTasks({ today: '2026-12-30', attention: [], crew: null, unbilled: [], noRate: [] }), [])
  const paid = { ...crew, payroll: { 'month_2026-11-01': { status: 'paid', owedTotal: 0, workers: [] } }, activeObjectsWithoutCrewNext7days: [] }
  assert.deepEqual(d.dailyTasks({ today: '2026-12-30', attention: [], crew: paid, unbilled: [], noRate: [] }), [])
})

test('Telegram: the 7:00 digest carries Рулетка’s list', async () => {
  assert.equal(formatTasks(null), ''); assert.equal(formatTasks({ computed_at: 'x', tasks: [] }), '')
  assert.match(formatTasks({ computed_at: 'x', tasks: [{ ua: 'brukivka: виставте' }] }), /🧭 Справи від Рулетки:\n1\. brukivka: виставте/)
  const sent = []
  const notify = createNotifier('c', async (m, b) => sent.push(b), { pending: async () => [], markNotified: async () => {}, linkedChats: async () => [7],
    digest: async () => [], tasks: async () => ({ computed_at: 'x', tasks: [{ key: 'k', ua: 'brukivka: виставте фактуру', cz: '' }] }) })
  await notify(new Request('https://x/notify', { method: 'POST', headers: { 'x-cron-secret': 'c' }, body: JSON.stringify({ mode: 'digest' }) }))
  assert.match(sent[0].text, /Справи від Рулетки[\s\S]*виставте фактуру/)
})

test('home shows the list with «Завтра»; snapshot only in real mode; table is owner-only', () => {
  const h = readFileSync(new URL('../src/app/home/HomeOverview.tsx', import.meta.url), 'utf8')
  assert.match(h, /Сьогодні з Рулеткою/); assert.match(h, /daily\.snooze\(t\.key\)/)
  const u = readFileSync(new URL('../src/features/assistant/useDailyTasks.ts', import.meta.url), 'utf8')
  assert.match(u, /if \(!attention \|\| !extra \|\| demo \|\| !stored\) return/)
  const sql = readFileSync(new URL('../supabase/migrations/20261230100000_assistant_tasks.sql', import.meta.url), 'utf8')
  assert.match(sql, /m\.role = 'OWNER'/); assert.match(sql, /grant execute on function public\.telegram_tasks\(bigint\) to service_role/)
})

test('VALUES-01: every work gets a suggested norm; no rates → typical rate', () => {
  const { suggestedNorm, fallbackNorm, SUGGESTED_RATE_KC } = wp
  assert.equal(suggestedNorm('Montáž sádrokartonu', 'm²', false), 16)
  assert.equal(suggestedNorm('Щось незвичне', 'м²', false), 15)
  assert.equal(suggestedNorm('Щось незвичне', 'шт', false), 5)
  assert.equal(suggestedNorm('Щось незвичне', 'паушально', true), 1)
  assert.equal(fallbackNorm('год', false), 8)
  assert.ok(SUGGESTED_RATE_KC > 0)
  const card = readFileSync('src/features/objectScreen/ProfitCard.tsx', 'utf8')
  assert.match(card, /Прийняти всі пропозиції/)
  assert.match(card, /rateSuggested/)
})
