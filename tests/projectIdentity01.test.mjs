import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const sql = await readFile(new URL('../supabase/migrations/20261212120000_project_identity_update.sql', import.meta.url), 'utf8')
const screen = await readFile(new URL('../src/features/objectScreen/ObjectScreen.tsx', import.meta.url), 'utf8')

test('save_project_identity: owner-only, tenant-scoped, two columns, no broad grant', () => {
  assert.match(sql, /security definer set search_path = ''/)
  assert.match(sql, /m\.role = 'OWNER'/)
  assert.match(sql, /p\.tenant_id = p_tenant_id/)
  assert.match(sql, /set name = v_name, customer_name = v_customer/)
  assert.match(sql, /revoke all on function public\.save_project_identity\(uuid, uuid, text, text\) from public, anon, authenticated/)
  assert.match(sql, /grant execute on function public\.save_project_identity\(uuid, uuid, text, text\) to authenticated/)
  assert.doesNotMatch(sql, /grant update/i)
})

test('object screen: name and customer editable, no lock icons, work library with add-new', () => {
  assert.doesNotMatch(screen, /🔒/)
  assert.doesNotMatch(screen, /readOnly aria-readonly="true" title=\{BLOCKED\.identity\}/)
  assert.match(screen, /field\('f-customer', 'customer', 'Клієнт'/)
  assert.match(screen, /list="work-catalog"/)
  assert.match(screen, /\+ у бібліотеку/)
})
