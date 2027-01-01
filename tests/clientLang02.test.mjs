import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { langFromPhone } from '../src/domain/clientLang.ts'

test('the customer language is guessed from the phone until the owner picks one', () => {
  assert.equal(langFromPhone('+420 777 123 456'), 'cz')
  assert.equal(langFromPhone('00421 900 000 000'), 'cz')
  assert.equal(langFromPhone('+380 66 817 04 84'), 'ua')
  assert.equal(langFromPhone('777 123 456'), null)
  const panel = readFileSync('src/features/projects/ProjectsPanel.tsx', 'utf8')
  assert.match(panel, /customer_contact: phone\.trim\(\) \|\| null, client_lang: clientLang/)
  assert.match(panel, /<ClientLangField /)
})
