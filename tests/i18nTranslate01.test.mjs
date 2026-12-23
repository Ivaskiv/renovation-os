import { test } from 'node:test'
import assert from 'node:assert/strict'
import { translateCs, missingCs, resetMissingCs } from '../src/domain/i18n/translate.ts'
import { translateObjectCopy, translateAssistantHtml } from '../src/domain/i18n/objectCopy.ts'

test('dictionary exact and numeric template preserve the source number', () => {
  assert.deepEqual(translateCs('Кімната'), { text: 'Místnost', missing: false })
  assert.deepEqual(translateCs('Кошторис v42 · чернетка'), { text: 'Rozpočet v42 · koncept', missing: false })
  assert.deepEqual(translateCs('  Кімната\u00a0\n'), { text: '  Místnost\u00a0\n', missing: false })
})

test('phrases respect Unicode letter boundaries and longer terms win', () => {
  assert.deepEqual(translateCs('Плитка!'), { text: 'Obklady a dlažby!', missing: false })
  assert.deepEqual(translateCs('Плиткава!'), { text: 'Плиткава!', missing: true })
  assert.deepEqual(translateCs('Кімната велика!', { Кімната: 'Pokoj', 'Кімната велика': 'Velký pokoj' }), { text: 'Velký pokoj!', missing: false })
})

test('owner terms override dictionary, non-Cyrillic text is untouched', () => {
  assert.deepEqual(translateCs('Кімната', { Кімната: 'Pokoj' }), { text: 'Pokoj', missing: false })
  assert.deepEqual(translateCs('Praha 42', { 'Praha 42': 'Other' }), { text: 'Praha 42', missing: false })
})

test('untranslated text is returned intact and missing templates are unique', () => {
  resetMissingCs()
  const original = '  Невідомий тестовий код 987  '
  assert.deepEqual(translateCs(original), { text: original, missing: true })
  translateCs('Невідомий тестовий код 654')
  assert.deepEqual(missingCs(), ['Невідомий тестовий код {n}'])
  resetMissingCs()
  assert.deepEqual(missingCs(), [])
})

test('mixed messages and escaped assistant HTML preserve user names', () => {
  const t = value => translateCs(value).text
  assert.equal(translateObjectCopy('Кімната!', t, ['Кімната']), 'Кімната!')
  assert.equal(translateAssistantHtml('<b>Кімната</b> Плитка!', t, ['Кімната']), '<b>Кімната</b> Obklady a dlažby!')
  assert.equal(translateAssistantHtml('<b>Плитка &amp; &lt;name&gt;</b>', t, ['Плитка & <name>']), '<b>Плитка &amp; &lt;name&gt;</b>')
})
