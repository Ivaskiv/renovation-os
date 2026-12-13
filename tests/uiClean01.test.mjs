import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const screen = readFileSync(new URL('../src/features/objectScreen/ObjectScreen.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/features/objectScreen/objectScreen.css', import.meta.url), 'utf8')

test('autosave: no Save buttons for the estimate or the brief, one status pill', () => {
  assert.doesNotMatch(screen, />\{status === 'saving' \? 'Збереження…' : 'Зберегти'\}</)
  assert.doesNotMatch(screen, /'Зберегти відомості'/)
  assert.match(screen, /window\.setTimeout\(\(\) => \{ void saveRef\.current\(\) \}, 800\)/)
  assert.match(screen, /Збережено\{savedAt/)
  assert.doesNotMatch(screen, /showToast\('Збережено'\)|showToast\('Відомості збережено'\)/)
})
test('no per-row material line unless the row already holds a material sum', () => {
  assert.match(screen, /if \(!\(amt > 0\) \|\| m\.none\) return null/)
})
test('checks panel: one quiet "?" per check, no repeated assistant avatars; library action only while editing', () => {
  const checks = screen.slice(screen.indexOf('data-component="ChecksPanel"'), screen.indexOf('function BriefCard'))
  assert.doesNotMatch(checks, /<img src=\{checkIcon\}/)
  assert.match(css, /\.c-name \.lib-add\{display:none\}/)
  assert.match(css, /\.c-name:focus-within \.lib-add\{display:inline-block\}/)
})
