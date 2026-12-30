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

test('inside Telegram the next step is Telegram’s own MainButton, cleaned up on leave', () => {
  const s = readFileSync(new URL('../src/features/objectScreen/StageHeader.tsx', import.meta.url), 'utf8')
  assert.match(s, /mb\.setText\(label\); mb\.onClick\(handler\); mb\.show\(\)/)
  assert.match(s, /return \(\) => \{ mb\.offClick\(handler\); mb\.hide\(\) \}/)
  assert.match(s, /!tg\?\.initData && <div className="next-dock"/)
})
