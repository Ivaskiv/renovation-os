import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
const crew = await server.ssrLoadModule('/src/domain/crew.ts')
const dialog = await server.ssrLoadModule('/src/features/crew/CrewMemberDialog.tsx')
await server.close()
const catalog = [{ code: 'tiler', name_uk: 'Плиточник', name_cs: 'Obkladač' }, { code: 'electric', name_uk: 'Електрик', name_cs: 'Elektrikář' }, { code: 'painter', name_uk: 'Маляр', name_cs: 'Malíř' }]
const input = extra => ({ skills: [], rate: '', speed: 1, engagement: '', limit: '12', ...extra })

test('profile parsing: rate with comma and spaces, empty rate allowed, wrong values flagged', () => {
  assert.deepEqual(crew.parseProfile(input({ rate: '350,50', skills: ['tiler', 'tiler', 'painter'], engagement: 'osvc', limit: '24', speed: 1.2 }), ['tiler', 'painter']),
    { profile: { skills: ['painter', 'tiler'], hourly_rate_cents: 35050, speed: 1.2, engagement: 'osvc', daily_hours_limit: 24 }, errors: {} })
  assert.equal(crew.parseProfile(input({ rate: '1 200' }), []).profile.hourly_rate_cents, 120000)
  assert.equal(crew.parseProfile(input(), []).profile.hourly_rate_cents, null)
  for (const [field, extra] of [['rate', { rate: 'abc' }], ['rate', { rate: '20000' }], ['limit', { limit: '25' }], ['limit', { limit: '0' }], ['limit', { limit: '7.5' }], ['speed', { speed: 3 }], ['engagement', { engagement: 'cash' }], ['skills', { skills: ['ghost'] }]])
    assert.equal(crew.parseProfile(input(extra), ['tiler']).errors[field], true, field + ' ' + JSON.stringify(extra))
})

test('profile round trip, labels and skill names', () => {
  const p = { skills: ['tiler'], hourly_rate_cents: 35050, speed: 1.2, engagement: 'dpp', daily_hours_limit: 10 }
  assert.deepEqual(crew.parseProfile(crew.profileInput(p), ['tiler']).profile, p)
  assert.equal(crew.rateLabel(35000, true), '350\u00a0Kč/год'); assert.equal(crew.rateLabel(null, false), 'sazba neuvedena')
  assert.deepEqual(crew.skillNames(['tiler', 'gone'], catalog, false), ['Obkladač', 'gone'])
  assert.deepEqual(Object.keys(crew.ENGAGEMENT_LABEL), ['osvc', 'dpp', 'hpp', 'fuska'])
})

test('best people for a skill: active only, faster first, then cheaper', () => {
  const people = [{ id: 'a', skills: ['tiler'], speed: 1, hourly_rate_cents: 30000 }, { id: 'b', skills: ['tiler'], speed: 1.2, hourly_rate_cents: 40000 }, { id: 'c', skills: ['tiler'], speed: 1, hourly_rate_cents: 25000 }, { id: 'd', skills: ['tiler'], speed: 2, active: false }, { id: 'e', skills: ['painter'], speed: 2 }]
  assert.deepEqual(crew.bestFor(people, 'tiler').map(p => p.id), ['b', 'c', 'a'])
})

test('skill search matches Ukrainian, Czech and code; selected first', () => {
  assert.deepEqual(crew.filterSpecializations(catalog, 'obklad', []).map(s => s.code), ['tiler'])
  assert.deepEqual(crew.filterSpecializations(catalog, 'електр', []).map(s => s.code), ['electric'])
  assert.equal(crew.filterSpecializations(catalog, '', ['painter'])[0].code, 'painter')
})

test('dialog: fields, presets and an honest empty catalog state', () => {
  const props = { member: { id: 'm', name: 'Oleh', phone: '+420', trade: 'плиточник' }, busy: false, onSave: async () => true, onClose: () => {} }
  const html = renderToStaticMarkup(createElement(dialog.CrewMemberDialog, { ...props, catalog, catalogState: 'ready' }))
  for (const text of ['Профіль працівника', 'Ставка, Kč/год', 'Форма роботи', 'Швидкість', 'Ліміт годин на день', '24 · охорона', 'Плиточник', 'OSVČ']) assert.ok(html.includes(text), text)
  assert.match(html, /Раніше вказано текстом: «плиточник»/)
  const empty = renderToStaticMarkup(createElement(dialog.CrewMemberDialog, { ...props, catalog: [], catalogState: 'ready' }))
  assert.match(empty, /Підтверджених спеціалізацій ще немає/)
})

test('migration validates skills against approved specializations; schedule falls back to old columns', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261226100000_crew_member_profile.sql', import.meta.url), 'utf8')
  assert.match(sql, /t\.status = 'APPROVED'/); assert.match(sql, /daily_hours_limit between 1 and 24/); assert.match(sql, /engagement in \('osvc', 'dpp', 'fuska'\)/)
  assert.doesNotMatch(sql, /drop table|drop column/i)
  const source = await readFile(new URL('../src/features/crew/CrewSchedule.tsx', import.meta.url), 'utf8')
  assert.match(source, /r\.error \? client\.from\('crew_members'\)\.select\(LEGACY_COLUMNS\)/)
})
