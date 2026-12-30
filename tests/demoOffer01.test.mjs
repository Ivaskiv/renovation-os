import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const d = await vite.ssrLoadModule('/src/domain/demoOffer.ts')
await vite.close()

test('the DEMO invitation shows once, never during DEMO or the tour, and the DEMO card stays', () => {
  assert.equal(d.showDemoOffer({ ready: true, demoMode: false, touring: false, seen: false }), true)
  assert.equal(d.showDemoOffer({ ready: false, demoMode: false, touring: false, seen: false }), false)
  assert.equal(d.showDemoOffer({ ready: true, demoMode: true, touring: false, seen: false }), false)
  assert.equal(d.showDemoOffer({ ready: true, demoMode: false, touring: true, seen: false }), false)
  assert.equal(d.showDemoOffer({ ready: true, demoMode: false, touring: false, seen: true }), false)
  const dash = readFileSync(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  assert.match(dash, /onStart=\{\(\) => \{ closeDemoOffer\(\); startTour\(\) \}\}/)
  assert.match(dash, /<DemoCard /, 'the card on Home is kept')
  const m = readFileSync(new URL('../src/app/home/DemoOffer.tsx', import.meta.url), 'utf8')
  assert.match(m, /showModal\(\)/); assert.match(m, /onCancel=/, 'Esc = «Пізніше»')
})
