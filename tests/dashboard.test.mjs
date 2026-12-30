import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'

const initial = "useState<{ status: 'loading' | 'ready' | 'error'; projects: Awaited<ReturnType<typeof listProjects>> }>({ status: 'loading', projects: [] })"
async function render(status, projects = [], language = 'ua') {
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'dashboard-test-state', enforce: 'pre', transform(code, id) {
    return id.endsWith('/src/app/Dashboard.tsx') ? code.replace(initial, `useState(${JSON.stringify({ status, projects })})`).replace("useState<Language>('ua')", `useState<Language>('${language}')`) : null
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { Dashboard } = await server.ssrLoadModule('/src/app/Dashboard.tsx')
    return renderToStaticMarkup(createElement(Dashboard, { identity: { tenantId: 't', companyName: 'Company' }, onSignOut() {} }))
  } finally { await server.close() }
}
test('home lists tenant objects as dense rows without fabricated figures before facts load', async () => {
  const html = await render('ready', [{ id: '1', tenant_id: 't', name: '<Site>', customer_name: null, state: 'DRAFT' }])
  assert.match(html, /&lt;Site&gt;/); assert.match(html, /class="home-row"/); assert.doesNotMatch(html, /<Site>/)
  assert.match(html, /Активні об’єкти/); assert.match(html, /Справи на сьогодні/); assert.match(html, /Сьогодні/)
  assert.doesNotMatch(html, /unified-project-card|Kč/)
  assert.match(html, /aria-pressed="true"[^>]*>Активні/)
})
test('loading, error, empty and Czech states are distinct', async () => {
  assert.match(await render('loading'), /Завантаження об’єктів/)
  assert.match(await render('error'), /Не вдалося завантажити об’єкти/)
  assert.match(await render('ready'), /Об’єктів ще немає/)
  const cz = await render('ready', [], 'cz'); assert.match(cz, /Zatím nemáte žádné stavby/); assert.match(cz, /Úkoly na dnes/); assert.match(cz, /<h1>Dnes<\/h1>/)
})
test('dashboard reuses tenant project loader and guarded hash navigation', async () => {
  const source = await readFile(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  assert.match(source, /listProjects\(client, identity\.tenantId\)/)
  assert.match(source, /workspace: 'estimate', invalid: false/)
  assert.match(source, /navigate\('shifts'\)/)
  assert.match(source, /setProjectAction\(true\); navigate\('projects'\)/)
  assert.match(source, /if \(current\) setProjectResult/)
})
