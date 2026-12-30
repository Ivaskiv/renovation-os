import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audit } from './helpers/langAudit.mjs'
import { translateCs } from '../src/domain/i18n/translate.ts'

test('every Ukrainian text in src/ has Czech: a language branch or the dictionary', () => {
  const left = audit()
  assert.deepEqual(left.map(x => `${x.file}:${x.line} ${x.text.slice(0, 60)}`), [], 'Add a Czech version: ua ? … : …, or an entry in src/domain/i18n/csDictionary.json')
})
test('dictionary: whole text or nothing (names stay as they are), numbers keep their place', () => {
  assert.deepEqual(translateCs('Виставте рахунок 3'), { text: 'Vystavte fakturu 3', missing: false })
  assert.equal(translateCs('Скільки лишається').text, 'Kolik zbývá')
  assert.equal(translateCs('Олександр Петренко').missing, true)
  assert.equal(translateCs('Олександр Петренко').text, 'Олександр Петренко')
})
test('the whole screen follows the language: Dashboard and the portal use the screen translator', () => {
  assert.match(readFileSync('src/app/Dashboard.tsx', 'utf8'), /useCzScreen\(language\)/)
  assert.match(readFileSync('src/features/portal/PortalPage.tsx', 'utf8'), /useCzScreen\(lang\)/)
  const screen = readFileSync('src/shared/i18n/czScreen.ts', 'utf8')
  assert.match(screen, /input, textarea/)
  assert.match(screen, /node\.nodeValue = s\.orig/)
})
