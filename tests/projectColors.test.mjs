import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { projectColor } from '../src/features/crew/calendar.ts'

test('project color belongs to stable ID, independent of sorting and name', () => {
  const projects = [{ id: 'a', name: 'one' }, { id: 'b', name: 'two' }, { id: 'c', name: 'three' }, { id: 'd', name: 'four' }]
  const values = Object.fromEntries(projects.map(item => [item.id, projectColor(item.id)]))
  assert.equal(new Set(Object.values(values)).size, 4)
  for (const item of projects.reverse()) assert.equal(projectColor(item.id), values[item.id])
  assert.equal(projectColor('a'), projectColor('a'))
})
test('same project color reaches dashboard, projects and crew without changing draft status', async () => {
  const project = { id: 'a', tenant_id: 'tenant', name: 'Site', state: 'DRAFT', customer_name: null }
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'project-colors', enforce: 'pre', transform(code, id) {
    if (id.endsWith('/src/app/Dashboard.tsx')) return code.replace("useState<{ status: 'loading' | 'ready' | 'error'; projects: Awaited<ReturnType<typeof listProjects>> }>({ status: 'loading', projects: [] })", `useState(${JSON.stringify({ status: 'ready', projects: [project] })})`)
    if (id.endsWith('/src/features/projects/ProjectsPanel.tsx')) return code.replace('useState<Project[]>([])', `useState<Project[]>(${JSON.stringify([project])})`).replace("useState<'loading' | 'ready' | 'error'>('loading')", "useState<'loading' | 'ready' | 'error'>('ready')")
    return null
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { Dashboard } = await server.ssrLoadModule('/src/app/Dashboard.tsx')
    const { ProjectsPanel } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    const { ProjectCards } = await server.ssrLoadModule('/src/features/crew/CrewWorkspace.tsx')
    const dashboard = renderToStaticMarkup(createElement(Dashboard, { identity: { tenantId: 'tenant', companyName: 'Company' }, onSignOut() {} }))
    const projects = renderToStaticMarkup(createElement(ProjectsPanel, { client: {}, tenantId: 'tenant', userId: 'user', companyName: 'Company', language: 'ua', openForm: false, closeForm() {}, route: { section: 'projects', projectId: null, workspace: 'estimate', invalid: false }, onRoute() {} }))
    const crew = renderToStaticMarkup(createElement(ProjectCards, { projects: [project], language: 'ua' }))
    for (const html of [dashboard, projects, crew]) { assert.ok(html.includes(`background-color:${projectColor(project.id)}`)); assert.doesNotMatch(html, /Чернетка|Активна|>ВІДКРИТИ STAVBU</) }
    /* Home shows dense rows (archive and delete live in the objects list); full cards stay in Objects and Crew. */
    /* Crew shows compact tiles (crew-tile); the full card with archive and delete lives in Objects. */
    assert.match(crew, /class="crew-tile"/)
    for (const html of [projects]) { assert.match(html, /unified-project-card/); assert.match(html, /aria-label="Відкрити STAVBA"/); assert.match(html, /project-card-archive/); assert.match(html, /project-card-delete/); assert.match(html, /Архівування недоступне/) }
    assert.match(dashboard, /class="home-row"/); assert.match(projects, /saved-project/); assert.match(crew, /crew-tile/)
  } finally { await server.close() }
})
test('project colors provide readable white text and remain separate from brand colors', async () => {
  const theme = await readFile(new URL('../src/theme.css', import.meta.url), 'utf8')
  const colors = [...theme.matchAll(/--project-[1-4]:\s*(#[0-9a-f]{6})/gi)].map(match => match[1])
  assert.equal(colors.length, 4); assert.equal(new Set(colors).size, 4)
  function luminance(hex) { const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] }
  for (const color of colors) assert.ok(1.05 / (luminance(color) + .05) >= 4.5, `insufficient white text contrast on ${color}`)
  assert.match(theme, /--sidebar: #193c31/); assert.match(theme, /--info-soft:/); assert.match(theme, /--danger-soft:/); assert.match(theme, /--success-soft:/)
})

test('colliding project IDs get distinct colors regardless of input ordering', async () => {
  const { projectColorMap } = await import('../src/features/crew/calendar.ts')
  const ids = ['a', 'e', 'i']
  assert.equal(new Set(ids.map(projectColor)).size, 1, 'fixture must exercise a real hash collision')
  const first = projectColorMap(ids), reordered = projectColorMap([...ids].reverse())
  assert.equal(new Set(ids.map(id => first.get(id))).size, 3)
  for (const id of ids) assert.equal(first.get(id), reordered.get(id))
})

test('colliding IDs use the same resolved colors across all three project views', async () => {
  const { projectColorMap } = await import('../src/features/crew/calendar.ts')
  const projects = ['a', 'e', 'i'].map(id => ({ id, tenant_id: 'tenant', name: `Site ${id}`, state: 'DRAFT', customer_name: null }))
  const colors = projectColorMap(projects.map(project => project.id))
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'collision-views', enforce: 'pre', transform(code, id) {
    if (id.endsWith('/src/app/Dashboard.tsx')) return code.replace("useState<{ status: 'loading' | 'ready' | 'error'; projects: Awaited<ReturnType<typeof listProjects>> }>({ status: 'loading', projects: [] })", `useState(${JSON.stringify({ status: 'ready', projects })})`)
    if (id.endsWith('/src/features/projects/ProjectsPanel.tsx')) return code.replace('useState<Project[]>([])', `useState<Project[]>(${JSON.stringify([...projects].reverse())})`).replace("useState<'loading' | 'ready' | 'error'>('loading')", "useState<'loading' | 'ready' | 'error'>('ready')")
    return null
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { Dashboard } = await server.ssrLoadModule('/src/app/Dashboard.tsx')
    const { ProjectsPanel } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    const { ProjectCards } = await server.ssrLoadModule('/src/features/crew/CrewWorkspace.tsx')
    const views = [renderToStaticMarkup(createElement(Dashboard, { identity: { tenantId: 'tenant', companyName: 'Company' }, onSignOut() {} })), renderToStaticMarkup(createElement(ProjectsPanel, { client: {}, tenantId: 'tenant', userId: 'user', companyName: 'Company', language: 'ua', openForm: false, closeForm() {}, route: { section: 'projects', projectId: null, workspace: 'estimate', invalid: false }, onRoute() {} })), renderToStaticMarkup(createElement(ProjectCards, { projects: [projects[1], projects[2], projects[0]], language: 'ua' }))]
    for (const html of views) for (const project of projects) {
      const card = html.match(new RegExp(`<[^>]+style="background-color:([^"]+)"[^>]*>(?:(?!</(?:button|article)>)[\\s\\S])*?Site ${project.id}(?:(?!</(?:button|article)>)[\\s\\S])*?</(?:button|article)>`))
      assert.ok(card, `missing project ${project.id}`)
      assert.equal(card[1], colors.get(project.id)); assert.doesNotMatch(card[0], /Чернетка/)
    }
  } finally { await server.close() }
})
