import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const d = await server.ssrLoadModule('/src/domain/demoWorkspace.ts')
test.after(() => server.close())
const TODAY = '2026-12-28' // Monday

test('ДЕМО names are recognised, real names are not', () => {
  assert.equal(d.isDemoName('ДЕМО · Квартира Прага 9'), true)
  assert.equal(d.isDemoName('Квартира Прага 9'), false)
  assert.equal(d.isDemoName(null), false)
})

test('payload has the whole company: object, 3 workers, schedule, timesheet, 2 invoices', () => {
  const p = d.demoPayload(TODAY)
  assert.equal(p.members.length, 3)
  assert.ok(p.project.contract_cents > 0)
  assert.equal(p.invoices.length, 2)
  assert.ok(p.assignments.length > 30)
  assert.ok(p.worklogs.length > 10)
  assert.ok(JSON.stringify(p).length < 200000, 'fits the server limit')
})

test('schedule is weekdays only, timesheet only for past days, Marek 8 h', () => {
  const p = d.demoPayload(TODAY)
  for (const a of p.assignments) {
    const w = new Date(Date.UTC(2026, 11, 28 + a.day)).getUTCDay()
    assert.ok(w !== 0 && w !== 6, `day ${a.day} is a weekday`)
    assert.ok(a.m >= 0 && a.m < p.members.length)
  }
  assert.ok(p.worklogs.every(w => w.day < 0))
  assert.ok(p.worklogs.every(w => w.hours === (w.m === 2 ? 8 : 9)))
  const keys = new Set(p.assignments.map(a => a.m + ':' + a.day))
  assert.equal(keys.size, p.assignments.length, 'one assignment per worker per day')
})

test('invoices never exceed the contract; advance is paid', () => {
  const p = d.demoPayload(TODAY)
  const sum = p.invoices.reduce((s, i) => s + i.amount_cents, 0)
  assert.ok(sum <= p.project.contract_cents)
  assert.ok(p.invoices.some(i => i.kind === 'advance' && 'paid_day' in i))
})

test('document carries demo norms so «Скільки лишається» works without saving norms', () => {
  const doc = d.demoDocument()
  assert.ok(Object.keys(doc.demoNorms).length >= 5)
  assert.ok(doc.rows.work.length >= 8)
})

test('migration: demo excluded from digest and payroll lock, owner-only functions', () => {
  const name = readdirSync('supabase/migrations').find(f => f.endsWith('_demo_workspace.sql'))
  const sql = readFileSync('supabase/migrations/' + name, 'utf8')
  assert.ok((sql.match(/not p\.is_demo/g) || []).length >= 5)
  assert.match(sql, /not c\.is_demo/)
  assert.match(sql, /if not v_demo then/)
  assert.match(sql, /grant execute on function public\.delete_demo_workspace\(uuid\) to authenticated/)
  assert.doesNotMatch(sql, /drop function/i)
})
