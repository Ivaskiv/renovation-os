/* STYLE-01: one source of styles. Every CSS file may only get cleaner than tests/styleBaseline.json:
   - no new raw hex colours (use var(--…) from src/theme.css);
   - no new @media widths (breakpoints: 680 / 681 phone, 1050 tablet; fluid sizes do the rest);
   - the page frame (.main / .content / .sidebar sizes) is decided only in src/styles/layout.css and App.css.
   A new CSS file starts at zero. When you clean a file, lower its numbers: node tests/helpers/updateStyleBaseline.mjs */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audit } from './helpers/styleAudit.mjs'

const base = JSON.parse(readFileSync(new URL('./styleBaseline.json', import.meta.url), 'utf8'))
const BREAKPOINTS = [680, 681, 1050]
const FRAME_OWNERS = ['src/App.css', 'src/styles/layout.css']
const now = audit()

test('no file gains raw hex colours (tokens live in src/theme.css)', () => {
  for (const [file, a] of Object.entries(now)) {
    if (file === 'src/theme.css') continue
    const allowed = base[file]?.hex ?? 0
    assert.ok(a.hex <= allowed, `${file}: ${a.hex} raw colours (allowed ${allowed}) — use var(--…) from src/theme.css`)
  }
})

test('no new breakpoints: phone 680, tablet 1050, fluid in between', () => {
  for (const [file, a] of Object.entries(now)) {
    const allowed = new Set([...BREAKPOINTS, ...(base[file]?.media ?? [])])
    const extra = a.media.filter(w => !allowed.has(w))
    assert.deepEqual(extra, [], `${file}: new @media width ${extra.join(', ')}px — use 680/1050 or fluid sizes`)
  }
})

test('the page frame is set in one place', () => {
  for (const [file, a] of Object.entries(now)) {
    if (FRAME_OWNERS.includes(file)) continue
    assert.equal(a.frame, 0, `${file} sets .main/.content/.sidebar sizes — only src/styles/layout.css may`)
  }
})

test('the frame is fluid and the AI button floats instead of taking a column', () => {
  const layout = readFileSync(new URL('../src/styles/layout.css', import.meta.url), 'utf8')
  const theme = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8')
  for (const t of ['--gutter', '--gap', '--sidebar-w', '--launcher', '--fs-md', '--fs-2xl']) assert.match(theme, new RegExp(t + ':\\s*clamp\\('))
  assert.match(layout, /padding-inline:var\(--gutter\)/)
  assert.match(layout, /auto-fill,minmax\(min\(100%,var\(--card-min\)\),1fr\)/)
  const est = readFileSync(new URL('../src/features/estimates/components/EstimateSheet.css', import.meta.url), 'utf8')
  assert.doesNotMatch(est, /\.app-shell \.content\{padding-right/, 'no reserved column for the AI button')
  assert.match(readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8'), /import '\.\/styles\/layout\.css'/)
})
