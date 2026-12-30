import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const f = await vite.ssrLoadModule('/src/domain/firstRun.ts')
await vite.close()

test('first run only for a real company with no objects, until finished or skipped', () => {
  assert.equal(f.showFirstRun({ projectsReady: true, projects: 0, demoMode: false, dismissed: false }), true)
  assert.equal(f.showFirstRun({ projectsReady: false, projects: 0, demoMode: false, dismissed: false }), false, 'not while loading')
  assert.equal(f.showFirstRun({ projectsReady: true, projects: 1, demoMode: false, dismissed: false }), false)
  assert.equal(f.showFirstRun({ projectsReady: true, projects: 0, demoMode: true, dismissed: false }), false)
  assert.equal(f.showFirstRun({ projectsReady: true, projects: 0, demoMode: false, dismissed: true }), false)
})

test('people: named rows only, rate optional and sane, at most three', () => {
  const r = f.peopleFields([{ name: ' Petr ', rate: '250' }, { name: '', rate: '999' }, { name: 'Oleh', rate: '' }, { name: 'Extra', rate: '1' }])
  assert.deepEqual(r.fields, [{ name: 'Petr', hourly_rate_cents: 25000 }, { name: 'Oleh', hourly_rate_cents: null }])
  assert.deepEqual(f.peopleFields([{ name: 'A', rate: '0' }]).bad, [0]); assert.deepEqual(f.peopleFields([{ name: 'A', rate: '20000' }]).bad, [0])
  assert.deepEqual(f.peopleFields([{ name: 'A', rate: '250,5' }]).fields[0].hourly_rate_cents, 25050)
})

test('wizard uses the same write paths as the screens and opens the new object', () => {
  const c = readFileSync(new URL('../src/app/home/FirstRun.tsx', import.meta.url), 'utf8')
  assert.match(c, /'crew_add_member'/); assert.match(c, /from\('projects'\)/); assert.match(c, /<TelegramLink /)
  const d = readFileSync(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  assert.match(d, /showFirstRun\(\{ projectsReady: projectResult\.status === 'ready'/)
  assert.match(d, /if \(projectId\) applyNavigation\(\{ section: 'projects', projectId/)
})
