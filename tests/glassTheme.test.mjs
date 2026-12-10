import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('glass effect is centralized, progressive, and respects reduced transparency', async () => {
  const theme = await readFile(new URL('../src/theme.css', import.meta.url), 'utf8')
  for (const token of ['--glass-bg', '--glass-border', '--glass-blur', '--glass-shadow', '--glass-highlight']) assert.ok(theme.includes(`${token}:`))
  assert.match(theme, /@supports\s*\(\(-webkit-backdrop-filter:/)
  assert.match(theme, /@media\s*\(prefers-reduced-transparency:\s*reduce\)/)
  assert.match(theme, /backdrop-filter:\s*none/)
  assert.match(theme, /\.sidebar\.drawer-open/)
  assert.match(theme, /\.estimate-calc-dialog/)
  assert.doesNotMatch(theme, /filter:\s*blur\([^)]*\).*?(?:\.work-table|\.material-table)/s)
})
test('colored project cards retain identity colors and get only a highlight', async () => {
  const theme = await readFile(new URL('../src/theme.css', import.meta.url), 'utf8')
  const rule = theme.match(/\/\* Colored project cards[\s\S]*?\n}/)?.[0]
  assert.ok(rule); assert.match(rule, /box-shadow:\s*var\(--glass-highlight\)/)
  assert.doesNotMatch(rule, /background|backdrop-filter/)
  for (const token of ['--project-1: #163d83', '--project-2: #8e441d', '--project-3: #11613f', '--project-4: #4c2c83']) assert.ok(theme.includes(token))
})
