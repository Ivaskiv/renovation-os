import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
const sql = name => readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8')
try {
  const recovery = await server.ssrLoadModule('/src/features/auth/PasswordRecovery.tsx')
  const copy = await server.ssrLoadModule('/src/features/auth/recoveryCopy.ts')
  const dev = await server.ssrLoadModule('/src/features/developer/DeveloperPanel.tsx')
  const service = await server.ssrLoadModule('/src/features/developer/service.ts')

  test('reset link returns to the current deployment root; copy exists in both languages', () => {
    assert.equal(copy.resetRedirect({ origin: 'https://renovation-os-iota.vercel.app', pathname: '/' }), 'https://renovation-os-iota.vercel.app/')
    assert.equal(copy.resetRedirect({ origin: 'http://localhost:5173', pathname: '/' }), 'http://localhost:5173/')
    assert.deepEqual(Object.keys(copy.recoveryCopy.ua).sort(), Object.keys(copy.recoveryCopy.cz).sort())
    assert.ok(copy.MIN_PASSWORD >= 8)
  })

  test('forgot-password form asks only for email; new-password form has two password fields', () => {
    const client = {}
    const forgot = renderToStaticMarkup(createElement(recovery.ForgotPasswordForm, { client, language: 'ua', initialEmail: 'a@b.cz', onBack: () => {} }))
    assert.match(forgot, /Відновлення пароля/); assert.match(forgot, /type="email"/); assert.match(forgot, /value="a@b\.cz"/); assert.doesNotMatch(forgot, /type="password"/)
    const fresh = renderToStaticMarkup(createElement(recovery.NewPasswordForm, { client, language: 'cz', onDone: () => {} }))
    assert.equal((fresh.match(/type="password"/g) ?? []).length, 2); assert.match(fresh, /Nové heslo/); assert.match(fresh, /autoComplete="new-password"|autocomplete="new-password"/)
  })

  test('sending a reset does not reveal whether the email exists and passes the redirect', async () => {
    const source = await readFile(new URL('../src/features/auth/PasswordRecovery.tsx', import.meta.url), 'utf8')
    assert.match(source, /resetPasswordForEmail\(email\.trim\(\), \{ redirectTo: resetRedirect\(window\.location\) \}\)/)
    assert.match(source, /updateUser\(\{ password \}\)/)
    const boundary = await readFile(new URL('../src/features/auth/AuthBoundary.tsx', import.meta.url), 'utf8')
    assert.match(boundary, /event === 'PASSWORD_RECOVERY'/); assert.match(boundary, /<NewPasswordForm/)
    const screen = await readFile(new URL('../src/features/auth/AuthScreen.tsx', import.meta.url), 'utf8')
    assert.match(screen, /recoveryCopy\[language\]\.forgot/)
  })

  test('platform admin check is false on any error; developer panel renders loading state', async () => {
    assert.equal(await service.readIsPlatformAdmin({ rpc: async () => ({ data: true, error: null }) }), true)
    assert.equal(await service.readIsPlatformAdmin({ rpc: async () => ({ data: null, error: { message: 'x' } }) }), false)
    assert.equal(await service.readIsPlatformAdmin({ rpc: async () => { throw new Error('offline') } }), false)
    const html = renderToStaticMarkup(createElement(dev.DeveloperPanel, { client: { rpc: () => new Promise(() => {}) }, language: 'ua' }))
    assert.match(html, /Заявки компаній/); assert.match(html, /Завантажуємо заявки/)
  })

  test('migrations: captured tables keep RLS and narrow grants; review functions are admin-only', async () => {
    const capture = await sql('20261224100000_capture_developer_and_activation_schema.sql')
    for (const table of ['company_activation_requests', 'tenant_provision_requests', 'developer_plan_authorizations', 'tenant_developer_subscriptions', 'developer_plan_audit'])
      assert.match(capture, new RegExp(`alter table public\\.${table} enable row level security`))
    assert.match(capture, /create table if not exists/); assert.doesNotMatch(capture, /drop table/i)
    assert.match(capture, /grant execute on function public\.provision_tenant_owner\(uuid, text, uuid\) to service_role;/)
    const review = await sql('20261224101000_platform_admin_company_review.sql')
    assert.match(review, /alter table public\.platform_admins enable row level security/)
    assert.match(review, /revoke all on public\.platform_admins from anon, authenticated/)
    for (const fn of ['list_company_activation_requests', 'review_company_activation_request'])
      assert.match(review, new RegExp(`function public\\.${fn}[\\s\\S]*?if not public\\.is_platform_admin\\(\\) then`))
    assert.doesNotMatch(review, /insert into public\.platform_admins/)
    assert.doesNotMatch(review, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)
  })
} finally { await server.close() }
