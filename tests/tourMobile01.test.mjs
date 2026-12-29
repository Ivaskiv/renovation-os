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
