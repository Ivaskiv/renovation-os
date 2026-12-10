import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'expose-lifecycle', enforce: 'pre', transform(code, id) { return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('async function changeProjectLifecycle(', 'export async function changeProjectLifecycle(') : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { listProjects, changeProjectLifecycle } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
  const rows = [
    { id: 'draft', tenant_id: 't', name: 'Draft', customer_name: null, state: 'DRAFT', archived_at: null, archive_revision: 0 },
    { id: 'archived', tenant_id: 't', name: 'Completed', customer_name: null, state: 'COMPLETED', archived_at: '2026-01-01T00:00:00Z', archive_revision: 1 },
  ]
  test('default project list excludes archive while explicit reports retain it', async () => {
    const client = { from() { return { select: () => ({ eq: () => ({ order: async () => ({ data: rows, error: null }) }) }) } } }
    assert.deepEqual((await listProjects(client, 't')).map(p => p.id), ['draft'])
    assert.deepEqual((await listProjects(client, 't', true)).map(p => p.id), ['draft', 'archived'])
  })
  test('undeployed archive column uses existing list without hiding other errors', async () => {
    let calls = 0
    const client = { from() { return { select: () => ({ eq: () => ({ order: async () => ++calls === 1 ? { data: null, error: { code: '42703' } } : { data: [(({ archived_at: _archivedAt, ...rest }) => rest)(rows[0])], error: null } }) }) } } }
    assert.equal((await listProjects(client, 't'))[0].id, 'draft'); assert.equal(calls, 2)
    const denied = { from() { return { select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { code: '42501' } }) }) }) } } }
    await assert.rejects(listProjects(denied, 't'))
  })
  test('archive and restore send expected revision and reject errors or unconfirmed responses', async () => {
    let args
    const client = { async rpc(name, params) { args = [name, params]; return { data: [{ id: 'draft', state: 'DRAFT', archived_at: '2026-01-01T00:00:00Z', archive_revision: 1 }], error: null } } }
    await changeProjectLifecycle(client, rows[0], 'archive')
    assert.deepEqual(args, ['change_project_lifecycle', { p_project_id: 'draft', p_action: 'archive', p_expected_revision: 0 }])
    client.rpc = async () => ({ data: null, error: new Error('revision conflict') })
    await assert.rejects(changeProjectLifecycle(client, rows[0], 'archive'), /revision conflict/)
    client.rpc = async () => ({ data: [], error: null })
    await assert.rejects(changeProjectLifecycle(client, rows[1], 'restore'), /unconfirmed/)
    await assert.rejects(changeProjectLifecycle(client, { ...rows[0], archive_revision: undefined }, 'archive'), /unavailable/)
  })
} finally { await server.close() }
