import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('project screen renders the stored draft status and themed card without inventing project data', async () => {
  const fixture = [{ id: '11111111-1111-1111-1111-111111111111', tenant_id: 'tenant', name: 'Site A', customer_name: null, state: 'DRAFT' }]
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'projects-ready', enforce: 'pre', transform(code, id) {
    return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('useState<Project[]>([])', `useState<Project[]>(${JSON.stringify(fixture)})`).replace("useState<'loading' | 'ready' | 'error'>('loading')", "useState<'loading' | 'ready' | 'error'>('ready')") : null
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { ProjectsPanel } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    for (const [language, status] of [['ua', 'Чернетка'], ['cz', 'Koncept']]) {
      const html = renderToStaticMarkup(createElement(ProjectsPanel, { language, tenantId: 'tenant', userId: 'user', companyName: 'Company', client: {}, openForm: false, closeForm() {}, route: { section: 'projects', projectId: null, workspace: 'estimate', invalid: false }, onRoute() {} }))
      assert.match(html, /Site A/); assert.ok(!html.includes(status)); assert.match(html, /background-color:var\(--project-/)
      assert.doesNotMatch(html, /Активна|Aktivní|100 000|2026-12/)
    }
  } finally { await server.close() }
})
test('approved colors and component styles use the existing theme entrypoint', async () => {
  const tokens = await readFile(new URL('../src/theme.css', import.meta.url), 'utf8')
  const appCss = await readFile(new URL('../src/App.css', import.meta.url), 'utf8')
  const logo = await readFile(new URL('../src/app/BrandMark.tsx', import.meta.url), 'utf8')
  assert.match(tokens, /--project-1: #163d83/); assert.match(tokens, /--logo-1: #c5db71/)
  assert.equal((appCss.match(/@import '\.\/theme\.css'/g) ?? []).length, 1)
  assert.match(appCss, /background:linear-gradient\(115deg,var\(--brand-dark\)/)
  for (const n of [1,2,3]) assert.ok(logo.includes(`var(--logo-${n})`))
})
