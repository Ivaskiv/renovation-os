import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const d = await server.ssrLoadModule('/src/domain/projectFiles.ts')
test.after(() => server.close())

test('path starts with tenant and project (the storage rules check these folders)', () => {
  assert.equal(d.filePath('t1', 'p1', 'photo', 'image/jpeg', 'x'), 't1/p1/photo-x.jpg')
  assert.equal(d.filePath('t1', 'p1', 'receipt', 'application/pdf', 'y'), 't1/p1/receipt-y.pdf')
  assert.equal(d.acceptedType('image/heic'), true); assert.equal(d.acceptedType('text/html'), false)
})

test('photos shrink to 1600 px on the long side and never grow', () => {
  assert.deepEqual(d.fitSize(4032, 3024), { w: 1600, h: 1200 })
  assert.deepEqual(d.fitSize(3024, 4032), { w: 1200, h: 1600 })
  assert.deepEqual(d.fitSize(800, 600), { w: 800, h: 600 })
})

test('protocol photos and defect photos are kept apart', () => {
  const f = (o) => ({ id: Math.random(), handover_id: 'h', defect_id: null, ...o })
  const list = [f({}), f({ defect_id: 'd1' }), f({ defect_id: 'd2' }), f({ handover_id: 'other' })]
  assert.equal(d.filesFor(list, 'h').length, 1)
  assert.equal(d.filesFor(list, 'h', 'd1').length, 1)
  assert.equal(d.filesFor(list, 'x').length, 0)
})

test('migration: private bucket, owner-only storage and table rules, path bound to tenant and project', () => {
  const sql = readFileSync('supabase/migrations/20261228220000_project_files.sql', 'utf8')
  assert.match(sql, /'project-files', 'project-files', false/)
  assert.equal((sql.match(/m\.role = 'OWNER'/g) || []).length, 5)
  assert.match(sql, /\(storage\.foldername\(objects\.name\)\)\[2\]/)
  assert.match(sql, /check \(path like tenant_id::text \|\| '\/' \|\| project_id::text \|\| '\/%'\)/)
  assert.doesNotMatch(sql, /to anon|public = true/)
})
