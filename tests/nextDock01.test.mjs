import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the next step docks at the bottom once the banner scrolls away, with the same action', () => {
  const s = readFileSync(new URL('../src/features/objectScreen/StageHeader.tsx', import.meta.url), 'utf8')
  assert.match(s, /IntersectionObserver/); assert.match(s, /className="next-dock"/)
  assert.equal((s.match(/onClick=\{click\}/g) ?? []).length, 2, 'banner and dock run the same step')
  assert.match(s, /away && !n\.done/)
  const css = readFileSync(new URL('../src/features/objectScreen/objectScreen.css', import.meta.url), 'utf8')
  assert.match(css, /\.next-dock\{position:fixed/); assert.match(css, /bottom:calc\(76px \+ env\(safe-area-inset-bottom,0px\)\)/, 'above the phone bottom bar')
})
