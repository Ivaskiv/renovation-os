import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('crew page: side panels stack full width and the crew list is a card grid (no empty column beside it)', async () => {
  const css = await readFile(new URL('../src/features/crew/crewSchedule.css', import.meta.url), 'utf8')
  const last = rule => css.lastIndexOf(rule)
  assert.ok(last('.cs-side{grid-template-columns:minmax(0,1fr)}') > last('.cs-side{grid-template-columns:repeat(auto-fit'))
  assert.match(css, /\.cs-members\{grid-template-columns:repeat\(auto-fill,minmax\(min\(260px,100%\),1fr\)\)/)
})
