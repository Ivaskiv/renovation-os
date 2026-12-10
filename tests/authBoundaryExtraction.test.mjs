import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('extracted authentication screen retains localized login and access states', async () => {
  const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { AuthScreen } = await server.ssrLoadModule('/src/features/auth/AuthScreen.tsx')
    const noOp = () => {}
    const form = { language: 'ua', setLanguage: noOp, register: false, setRegister: noOp, email: '', setEmail: noOp, password: '', setPassword: noOp, busy: false, error: false, setError: noOp, confirmation: false, setConfirmation: noOp, submit: noOp }
    const render = (view, state = form) => renderToStaticMarkup(createElement(AuthScreen, { view, form: state, client: {}, signOut: noOp, retryAccess: noOp }))
    assert.match(render('login'), /Електронна пошта/)
    assert.match(render('login', { ...form, language: 'cz' }), /Heslo/)
    assert.match(render('forbidden'), /немає доступу власника/)
    assert.match(render('noCompany'), /Активація компанії/)
    assert.match(render('revalidating'), /Зачекайте/)
  } finally { await server.close() }
})

test('one Supabase initializer feeds the persistent auth boundary and projects stay mounted', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const client = await readFile(new URL('../src/shared/lib/supabase/client.ts', import.meta.url), 'utf8')
  const boundary = await readFile(new URL('../src/features/auth/AuthBoundary.tsx', import.meta.url), 'utf8')
  const dashboard = await readFile(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
  assert.match(app, /<AuthBoundary\s*\/>/)
  assert.doesNotMatch(app, /createClient|onAuthStateChange|<form/)
  assert.equal((client.match(/createClient\(authUrl, authKey\)/g) ?? []).length, 1)
  assert.match(boundary, /const form = useAuthForm\(\)/)
  assert.match(boundary, /hidden=\{access\.state !== 'owner'\}><Dashboard/)
  assert.match(dashboard, /projectsMounted && <div id="projects"[^>]*hidden=/)
})
