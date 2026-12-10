import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

test('card actions target the exact project and delete does not navigate', async () => {
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'expose-card-actions', enforce: 'pre', transform(code, id) {
    return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('function ProjectCardActions(', 'export function ProjectCardActions(').replace('function DeleteProjectDialog(', 'export function DeleteProjectDialog(') : null
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { ProjectCardActions, DeleteProjectDialog } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    const project = { id: 'real-project-id', tenant_id: 'tenant', name: '<Site>', state: 'DRAFT', customer_name: null }
    let opened = null, target = null, archived = null, cancelled = 0
    const props = { project, language: 'ua', busy: false, onOpen: id => { opened = id }, onDelete: value => { target = value }, onArchive: value => { archived = value } }
    const tree = ProjectCardActions(props), [open, actions] = tree.props.children
    const [archive, remove] = actions.props.children
    assert.match(archive.props['aria-label'], /Архівування недоступне/); assert.equal(archive.props.disabled, true)
    const completed = { ...project, state: 'COMPLETED', archived_at: null, archive_revision: 0 }
    const availableArchive = ProjectCardActions({ ...props, project: completed }).props.children[1].props.children[0]
    assert.equal(availableArchive.props.disabled, false); availableArchive.props.onClick(); assert.equal(archived, completed); assert.equal(opened, null)
    assert.equal(ProjectCardActions({ ...props, project: { ...completed, state: 'DRAFT' } }).props.children[1].props.children[0].props.disabled, false)
    assert.equal(ProjectCardActions({ ...props, project: { ...completed, state: 'ACTIVE' } }).props.children[1].props.children[0].props.disabled, false)
    assert.equal(ProjectCardActions({ ...props, project: { ...completed, archived_at: undefined } }).props.children[1].props.children[0].props.disabled, true)
    assert.equal(open.props['aria-label'], 'Відкрити STAVBA'); assert.equal(open.props.title, '<Site>')
    assert.equal(remove.props['aria-label'], 'Видалити STAVBA'); assert.equal(remove.props.title, "Видалити об'єкт")
    remove.props.onClick(); assert.equal(opened, null); assert.equal(target, project)
    open.props.onClick(); assert.equal(opened, project.id)
    const html = renderToStaticMarkup(createElement(DeleteProjectDialog, { project, language: 'ua', busy: false, error: null, eligible: true, onCancel: () => { cancelled++ }, onConfirm() {} }))
    assert.match(html, /&lt;Site&gt;/); assert.match(html, /імпортовані Excel-дані та робочий кошторис/); assert.doesNotMatch(html, /disabled=""[^>]*>ВИДАЛИТИ/)
    assert.equal(cancelled, 0)
  } finally { await server.close() }
})
test('dependent estimates cascade and UI requires guarded deletion', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261115141320_project_working_estimate.sql', import.meta.url), 'utf8')
  const source = await readFile(new URL('../src/features/projects/ProjectsPanel.tsx', import.meta.url), 'utf8')
  const styles = await readFile(new URL('../src/App.css', import.meta.url), 'utf8')
  assert.match(sql, /references public\.projects\(tenant_id, id\) on delete cascade/i)
  assert.match(source, /if \(deleting\.current \|\| busy \|\| target\.tenant_id !== tenantId \|\| target\.state !== 'DRAFT'\)/); assert.match(source, /if \(!deleteTarget\) return/); assert.match(source, /table\.delete\(\)\.eq\('tenant_id', tenantId\)\.eq\('id', project\.id\)\.eq\('state', 'DRAFT'\)/)
  assert.match(styles, /\.project-card-action\{[^}]*width:44px;height:44px/); assert.match(styles, /\.project-card-action\{[^}]*top:4px;right:4px/); assert.match(styles, /\.project-card-action\{[^}]*border:0;[^}]*background:transparent/)
  assert.match(styles, /\.unified-project-card::before\{[^}]*pointer-events:none/); assert.match(styles, /\.unified-project-card \.project-card-secondary\{top:auto;right:15px;bottom:15px;gap:11px/); assert.match(styles, /\.unified-project-card \.project-card-secondary \.project-card-action\{width:46px;height:46px/); assert.match(styles, /\.saved-project-list \.unified-project-card\{min-height:160px;padding:18px 70px 76px 18px/); assert.match(source, /M4 20 20 4M5 4h15v15/);
  assert.match(styles, /\.project-card-secondary\{position:absolute;top:52px;right:4px;display:flex;gap:8px/); assert.match(styles, /\.project-card-secondary \.project-card-action\{[^}]*width:44px;height:44px[^}]*border-radius:50%[^}]*color:var\(--project-on\)/); assert.match(styles, /prefers-reduced-motion:reduce/); assert.match(styles, /prefers-reduced-transparency:reduce/); assert.match(styles, /\.saved-project-list \.saved-project\{padding-right:116px\}/)
})
