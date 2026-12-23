import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { objectScreenSource } from './helpers/objectScreenSource.mjs'
const screen = objectScreenSource()
const css = readFileSync(new URL('../src/features/objectScreen/objectScreen.css', import.meta.url), 'utf8')

test('autosave: no Save buttons for the estimate or the brief, one status pill', () => {
  assert.doesNotMatch(screen, />\{status === 'saving' \? 'Збереження…' : 'Зберегти'\}</)
  assert.doesNotMatch(screen, /'Зберегти відомості'/)
  assert.match(screen, /window\.setTimeout\(\(\) => \{ void saveRef\.current\(\) \}, 800\)/)
  assert.match(screen, /t\(["']Збережено["']\)\}\{savedAt/)
  assert.doesNotMatch(screen, /showToast\('Збережено'\)|showToast\('Відомості збережено'\)/)
})
test('no per-row material line unless the row already holds a material sum', () => {
  assert.match(screen, /if \(!\(amt > 0\) \|\| m\.none\) return null/)
})
test('one money panel instead of checks panel + summary card; library action only while editing', () => {
  assert.doesNotMatch(screen, /data-component="ChecksPanel"|data-component="FinancialSummaryCard"/)
  assert.match(screen, /data-component="MoneyPanel"/)
  assert.match(css, /\.c-name \.lib-add\{display:none\}/)
  assert.match(css, /\.c-name:focus-within \.lib-add\{display:inline-block\}/)
})

test('only the chosen stage is on screen; locked stages show one line, not cards', () => {
  assert.match(screen, /\{view === 1 && <>/); assert.match(screen, /\{view === 2 && <SendCard/); assert.match(screen, /\{view === 4 && <InvoicesCard/)
  assert.doesNotMatch(screen, /'заблоковано'/)
  assert.doesNotMatch(screen, /Без ПДВ, суми кінцеві\. Це планові суми/)
  assert.doesNotMatch(screen, /Тут лише <b>додаткові<\/b> матеріали/)
})
test('calculator icon: on every quantity field and «Порахувати матеріал» in my costs', () => {
  assert.match(screen, /aria-label=\{t\(["']Порахувати кількість за площею["']\)\}[^>]*><CalcIcon/)
  assert.match(screen, /<CalcIcon size=\{16\} \/>\{t\(["'] Порахувати матеріал["']\)\}/)
})
