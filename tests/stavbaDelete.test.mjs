import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'expose-delete-contract', enforce: 'pre', transform(code, id) {
  return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('async function deleteProject(', 'export async function deleteProject(').replace('function DeleteProjectDialog(', 'export function DeleteProjectDialog(') : null
} }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { deleteProject, listProjects, DeleteProjectDialog } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
  const original = [{ id: 'one', tenant_id: 'tenant', name: 'One', customer_name: null, state: 'DRAFT' }, { id: 'two', tenant_id: 'tenant', name: 'Two', customer_name: null, state: 'DRAFT' }]
  function fixture() {
    let rows = structuredClone(original), filters = [], error = null, session = 'owner', calls = 0
    const client = { auth: { getUser: async () => ({ data: { user: session ? { id: session } : null }, error: null }) }, from: name => {
      assert.equal(name, 'projects')
      return { delete: () => { calls++; filters = []; const chain = { eq(key, value) { filters.push([key, value]); return chain }, select() { return { maybeSingle: async () => { if (error) return { data: null, error }; const row = rows.find(item => filters.every(([key, value]) => item[key] === value)); if (row) rows = rows.filter(item => item !== row); return { data: row ?? null, error: null } } } } }; return chain }, select: () => ({ eq: (key, value) => ({ order: async () => ({ data: rows.filter(item => item[key] === value), error: null }) }) }) }
    } }
    return { client, filters: () => filters, calls: () => calls, setError: value => { error = value }, setSession: value => { session = value } }
  }
  test('eligible draft dialog enables confirmation, cancel is inert, and pending disables it', () => {
    let writes = 0
    const props = { project: original[0], language: 'ua', error: null, onCancel() {}, onConfirm() { writes++ } }
    const ready = renderToStaticMarkup(createElement(DeleteProjectDialog, { ...props, busy: false, eligible: true }))
    assert.match(ready, /імпортовані Excel-дані та робочий кошторис/); assert.match(ready, /class="delete-project-button">ВИДАЛИТИ/); assert.equal(writes, 0)
    const pending = renderToStaticMarkup(createElement(DeleteProjectDialog, { ...props, busy: true, eligible: true }))
    assert.match(pending, /disabled=""[^>]*>Видалення/)
    const ineligible = renderToStaticMarkup(createElement(DeleteProjectDialog, { ...props, busy: false, eligible: false }))
    assert.match(ineligible, /disabled=""[^>]*>ВИДАЛИТИ/)
  })
  test('confirmed deletion filters tenant, project and DRAFT then reload preserves other project', async () => {
    const f = fixture(); await deleteProject(f.client, 'tenant', 'owner', original[0])
    assert.deepEqual(f.filters(), [['tenant_id', 'tenant'], ['id', 'one'], ['state', 'DRAFT']])
    assert.deepEqual(await listProjects(f.client, 'tenant'), [original[1]])
    assert.equal(f.calls(), 1)
  })
  test('zero rows, server denial, tenant mismatch and changed session do not report success', async () => {
    const f = fixture()
    await assert.rejects(deleteProject(f.client, 'tenant', 'owner', { ...original[0], id: 'missing' }), /No project was deleted/)
    f.setError(new Error('database denied')); await assert.rejects(deleteProject(f.client, 'tenant', 'owner', original[0]), /database denied/)
    f.setError(null); await assert.rejects(deleteProject(f.client, 'other', 'owner', original[0]), /not eligible/)
    f.setSession('other'); await assert.rejects(deleteProject(f.client, 'tenant', 'owner', original[0]), /not eligible/)
    assert.deepEqual(await listProjects(f.client, 'tenant'), original)
  })
} finally { await server.close() }

test('the existing confirmation handler locks while the first delete is pending', async () => {
  const project = { id: 'one', tenant_id: 'tenant', name: 'One', customer_name: null, state: 'DRAFT' }
  const hookSource = "export const useEffect = () => {}; export const useId = () => 'fixture-id'; export const useRef = value => ({ current: value }); export const useState = value => [typeof value === 'function' ? value() : value, () => {}]"
  const harness = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'delete-handler-harness', enforce: 'pre', resolveId(id) { if (id === 'virtual:delete-hooks') return '\0delete-hooks' }, load(id) { if (id === '\0delete-hooks') return hookSource }, transform(code, id) {
    if (id.endsWith('/src/shared/ui/useBackdropDismiss.ts')) return code.replace("from 'react'", "from 'virtual:delete-hooks'")
    if (!id.endsWith('/src/features/projects/ProjectsPanel.tsx')) return null
    return code.replace("import { useEffect, useId, useRef, useState } from 'react'", "import { useEffect, useId, useRef, useState } from 'virtual:delete-hooks'").replace('useState<Project | null>(null)\n  const [deleteError', `useState<Project | null>(${JSON.stringify(project)})\n  const [deleteError`)
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { ProjectsPanel } = await harness.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    let release, writes = 0, deleted = []
    const pending = new Promise(resolve => { release = resolve })
    const chain = { eq() { return chain }, select() { return { maybeSingle: () => pending } } }
    const client = { auth: { getUser: async () => ({ data: { user: { id: 'owner' } }, error: null }) }, from: () => ({ delete() { writes++; return chain }, select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) }) }
    const tree = ProjectsPanel({ client, tenantId: 'tenant', userId: 'owner', companyName: 'Company', language: 'ua', openForm: false, closeForm() {}, route: { section: 'projects', projectId: null, workspace: 'estimate', invalid: false }, onRoute() { return true }, onDeleted(id) { deleted.push(id) } })
    const dialog = tree.props.children.find(child => child && child.type && child.type.name === 'DeleteProjectDialog')
    assert.ok(dialog)
    const dialogTree = dialog.type(dialog.props)
    const actions = dialogTree.props.children.find(child => child?.props?.className === 'delete-dialog-actions')
    actions.props.children[0].props.onClick(); assert.equal(writes, 0)
    dialog.props.onConfirm(); dialog.props.onConfirm()
    await new Promise(resolve => setImmediate(resolve)); assert.equal(writes, 1)
    release({ data: project, error: null })
    await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(deleted, ['one'])
  } finally { await harness.close() }
})
