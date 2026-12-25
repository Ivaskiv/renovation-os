import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('actual sidebar renders the reference order and every section, unfinished ones disabled, in both languages', async () => {
  for (const [language, labels] of Object.entries({ ua: ['Головна', "Об&#x27;єкти", 'Бригада і графік', 'Приймання та акти', 'Фінанси та виплати', 'Словник ДНК', 'Фактури', 'Агент розвитку', 'Звітність'], cz: ['Přehled', 'Stavby', 'Tým a rozvrh', 'Přejímky a protokoly', 'Finance a výplaty', 'Slovník DNA', 'Faktury', 'Rozvojový agent', 'Reporty'] })) {
    const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'sidebar-language', enforce: 'pre', transform(code, id) { return id.endsWith('/src/app/Dashboard.tsx') ? code.replace("useState<Language>('ua')", `useState<Language>('${language}')`) : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
    try {
      const { Dashboard } = await server.ssrLoadModule('/src/app/Dashboard.tsx')
      const html = renderToStaticMarkup(createElement(Dashboard, { identity: { tenantId: 't', companyName: 'Company' }, onSignOut() {} }))
      const nav = html.match(/<nav class="navigation"[\s\S]*?<\/nav>/)[0]
      const buttons = [...nav.matchAll(/<button\b[\s\S]*?<\/button>/g)].map(match => match[0])
      /* All nine sections are listed; those without a working screen yet (3, 6, 7, 8) are disabled and marked «скоро». */
      assert.equal(buttons.length, labels.length)
      buttons.forEach((button, i) => { const soon = [3, 6, 7, 8].includes(i); assert.ok(button.includes(labels[i]), labels[i]); assert.equal(/ disabled=""/.test(button), soon); assert.equal(button.includes('nav-soon'), soon); assert.equal(/aria-current="page"/.test(button), i === 0) })
    } finally { await server.close() }
  }
})
