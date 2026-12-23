import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('mobile drawer exposes the existing navigation and backdrop when open', async () => {
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'drawer-open-test', enforce: 'pre', transform(code, id) {
    return id.endsWith('/src/app/Dashboard.tsx') ? code.replace('const [menuOpen, setMenuOpen] = useState(false)', 'const [menuOpen, setMenuOpen] = useState(true)') : null
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { Dashboard } = await server.ssrLoadModule('/src/app/Dashboard.tsx')
    const html = renderToStaticMarkup(createElement(Dashboard, { identity: { tenantId: 't', companyName: 'Company' }, onSignOut() {} }))
    assert.match(html, /aria-expanded="true" aria-controls="app-navigation"/)
    assert.match(html, /class="drawer-backdrop"/); assert.match(html, /class="sidebar drawer-open"/)
    assert.equal((html.match(/class="nav-item/g) ?? []).length, 8) // all sections listed; unfinished ones disabled «скоро»
    assert.match(html, /aria-label="Закрити меню"/)
  } finally { await server.close() }
})
test('drawer handlers restore focus and theme colors are defined centrally', async () => {
  const source = await readFile(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  const css = await readFile(new URL('../src/theme.css', import.meta.url), 'utf8')
  const calendar = await readFile(new URL('../src/features/crew/calendar.ts', import.meta.url), 'utf8')
  assert.match(source, /event.key === 'Escape'/); assert.match(source, /menuTrigger\.current\?\.focus\(\)/)
  assert.match(source, /document\.addEventListener\('keydown'/); assert.match(source, /document\.removeEventListener\('keydown'/)
  assert.match(css, /--project-1:/); assert.match(css, /--logo-1:/); assert.match(css, /--save-pending:/)
  assert.match(calendar, /var\(--project-1\)/); assert.doesNotMatch(calendar, /#[0-9a-f]{6}/i)
})
