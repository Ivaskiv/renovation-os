import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

test('extracted project loader retains the tenant-scoped read contract used by Crew', async () => {
  const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { listProjects } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    const calls = []
    const client = { from: table => { calls.push(table); return { select: columns => { calls.push(columns); return { eq: (field, value) => { calls.push([field, value]); return { order: async (field, options) => { calls.push([field, options]); return { data: [{ id: 'project', tenant_id: 'tenant', name: 'Site', customer_name: null, state: 'DRAFT' }], error: null } } } } } } } } }
    assert.deepEqual(await listProjects(client, 'tenant'), [{ id: 'project', tenant_id: 'tenant', name: 'Site', customer_name: null, state: 'DRAFT' }])
    assert.deepEqual(calls, ['projects', 'id,tenant_id,name,customer_name,state,archived_at,archive_revision', ['tenant_id', 'tenant'], ['created_at', { ascending: false }]])
    const shell = await readFile(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
    assert.match(shell, /<CrewWorkspace[^>]*loadProjects=\{listProjects\}/)
  } finally { await server.close() }
})
