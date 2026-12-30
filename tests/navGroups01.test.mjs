import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const g = await vite.ssrLoadModule('/src/domain/navGroups.ts')
const nav = await vite.ssrLoadModule('/src/app/navigation.ts')
await vite.close()

test('5 places hold every section exactly once; old #addresses still open the same screens', () => {
  const all = g.NAV_GROUPS.flatMap(x => x.sections)
  assert.equal(g.NAV_GROUPS.length, 5)
  assert.deepEqual([...all].sort(), [...nav.sections].sort())
  assert.equal(new Set(all).size, all.length)
  assert.equal(g.groupOf('finance').id, 'crew'); assert.equal(g.groupOf('invoices').id, 'money'); assert.equal(g.groupOf('handover').id, 'objects'); assert.equal(g.groupOf('dna').id, 'more')
  assert.equal(nav.parseNavigation('#finance').section, 'finance')
  for (const s of nav.sections) assert.ok(g.SECTION_LABEL[s][0] && g.SECTION_LABEL[s][1], s)
  assert.equal(g.SECTION_LABEL.dna[0], 'Мої роботи й ціни'); assert.equal(g.SECTION_LABEL.growth[0], 'Як заробити більше')
})

test('one source for the sidebar, the tabs and the phone bottom bar', () => {
  const d = readFileSync(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  assert.equal((d.match(/NAV_GROUPS\.map/g) ?? []).length, 2)
  assert.match(d, /className="section-tabs"/); assert.match(d, /className="bottom-nav"/)
  assert.match(d, /!\(active === 'projects' && route\.projectId\)/, 'no tabs inside an open object')
  const css = readFileSync(new URL('../src/styles/layout.css', import.meta.url), 'utf8')
  assert.match(css, /@media \(max-width:680px\)\{[\s\S]*\.app-shell \.bottom-nav\{position:fixed/)
})
