import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the tour and the feedback dialog live outside the sidebar, which is a hidden drawer on phones and in Telegram', () => {
  const src = readFileSync(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  const asideEnd = src.indexOf('</aside>')
  assert.ok(asideEnd > 0)
  assert.ok(src.indexOf('<PlatformTour') > asideEnd, 'PlatformTour after </aside>')
  assert.ok(src.indexOf('<FeedbackDialog') > asideEnd, 'FeedbackDialog after </aside>')
})

test('the tour skips hidden targets and speaks from the middle instead', () => {
  const src = readFileSync(new URL('../src/features/tour/PlatformTour.tsx', import.meta.url), 'utf8')
  assert.match(src, /getClientRects\(\)\.length > 0/)
})

test('on phones the bubble folds after it has been read: 6–10 s by text length', async () => {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const { readMs, NARROW_TOUR, TOUR } = await vite.ssrLoadModule('/src/domain/platformTour.ts')
    assert.equal(readMs('коротко'), 6000)
    assert.equal(readMs('x'.repeat(1000)), 10000)
    assert.equal(readMs('x'.repeat(120)), 8000)
    assert.ok(NARROW_TOUR >= 680, 'folds wherever the sidebar is a drawer')
    for (const s of TOUR) assert.ok(readMs(s.say[0]) <= 10000)
  } finally { await vite.close() }
})

test('the folded chip keeps Next/Back and can be reopened', () => {
  const src = readFileSync(new URL('../src/features/tour/PlatformTour.tsx', import.meta.url), 'utf8')
  assert.match(src, /tr-chip-open/); assert.match(src, /hidden=\{folded\}/); assert.match(src, /setPinned\(true\)/)
})

test('during the tour the AI launcher hides, so only one assistant is on screen', () => {
  const tsx = readFileSync(new URL('../src/features/tour/PlatformTour.tsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../src/features/tour/tour.css', import.meta.url), 'utf8')
  assert.match(tsx, /classList\.add\('tour-on'\)/); assert.match(tsx, /classList\.remove\('tour-on'\)/)
  assert.match(css, /\.tour-on \.ai-launcher/); assert.match(css, /\.tour-on \.launcher/)
})
