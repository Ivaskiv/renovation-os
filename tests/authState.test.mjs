import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'

const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'auth-state-test', enforce: 'pre', transform(code, id) { return (id.endsWith('/src/App.tsx') || id.endsWith('/src/app/Dashboard.tsx') || id.endsWith('/src/features/auth/authorization.tsx') || id.endsWith('/src/features/company/CompanyActivationForm.tsx') || id.endsWith('/src/features/account/OwnerAccount.tsx') || id.endsWith('/src/features/projects/ProjectsPanel.tsx') || id.endsWith('/src/features/company/CompanyProfile.tsx')) ? code.replace('async function readCompanyProfile(', 'export async function readCompanyProfile(').replace('async function saveCompanyProfile(', 'export async function saveCompanyProfile(').replace('function emptyCompanyProfile(', 'export function emptyCompanyProfile(').replace('function developerGrantLabel(', 'export function developerGrantLabel(').replace('async function deleteProject(', 'export async function deleteProject(').replace('function DeleteProjectDialog(', 'export function DeleteProjectDialog(').replace('async function readProject(', 'export async function readProject(').replace('async function createProject(', 'export async function createProject(').replace('async function readActivationRequest(', 'export async function readActivationRequest(').replace('async function submitActivationRequest(', 'export async function submitActivationRequest(') : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { readCompanyProfile, saveCompanyProfile, emptyCompanyProfile, Dashboard, Plans, developerGrantLabel, readDeveloperAuthorization, activateDeveloperPlan, OwnerAccount, readDeveloperSubscription, DeleteProjectDialog, listProjects, readProject, createProject, authEventAccess, authView, resolveAccess, commitAccess, CompanyActivationForm, readActivationRequest, submitActivationRequest, default: App } = { ...await server.ssrLoadModule('/src/App.tsx'), ...await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx'), ...await server.ssrLoadModule('/src/features/company/CompanyProfile.tsx'), ...await server.ssrLoadModule('/src/features/account/OwnerAccount.tsx'), ...await server.ssrLoadModule('/src/features/subscriptions/Plans.tsx'), ...await server.ssrLoadModule('/src/features/subscriptions/service.ts'), ...await server.ssrLoadModule('/src/features/company/CompanyActivationForm.tsx'), ...await server.ssrLoadModule('/src/features/auth/authorization.tsx'), ...await server.ssrLoadModule('/src/app/Dashboard.tsx') }
  test('same-user auth recovery retains the mounted identity only while access is rechecked', async () => {
    const identity = { userId: 'user-a', tenantId: 'tenant-a', companyName: 'Company' }
    const owner = { state: 'owner', identity }
    for (const event of ['SIGNED_IN', 'TOKEN_REFRESHED']) {
      const rechecking = authEventAccess(owner, event, 'user-a')
      assert.deepEqual(rechecking, { state: 'revalidating', identity })
      assert.deepEqual(authEventAccess(rechecking, event, 'user-a'), rechecking)
    }
    for (const [event, user] of [['SIGNED_OUT', undefined], ['SIGNED_IN', 'user-b'], ['TOKEN_REFRESHED', undefined]]) {
      assert.deepEqual(authEventAccess(owner, event, user), { state: 'loading' })
    }
    assert.deepEqual(authEventAccess({ state: 'forbidden' }, 'SIGNED_IN', 'user-a'), { state: 'loading' })
    const source = await readFile(new URL('../src/features/auth/AuthBoundary.tsx', import.meta.url), 'utf8')
    assert.match(source, /hidden=\{access\.state !== 'owner'\}><Dashboard/)
    assert.match(source, /resolveAccess\(authClient\)\.then/)
    assert.match(source, /commitAccess\(tracker, current, setAccess, \{ state: 'error' \}\)/)
  })
  test('dashboard with no verified project source does not display historic business values', () => {
    const html = renderToStaticMarkup(createElement(Dashboard, { identity: { tenantId: 'a', companyName: 'VIRASRO' }, onSignOut: () => {} }))
    assert.match(html, /VIRASRO/); assert.match(html, /Завантаження об’єктів/); assert.match(html, /Сьогодні з Рулеткою/)
    assert.doesNotMatch(html, /359[\s\u00a0]+750|kralupy2|PREVIEW|TEST|Тестов/i)
  })
  test('overview removes numbered kickers and duplicate projects while retaining navigation and actions in UA and CZ', async () => {
    const czServer = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'dashboard-cz-test', enforce: 'pre', transform(code, id) { return id.endsWith('/src/app/Dashboard.tsx') ? code.replace("useState<Language>('ua')", "useState<Language>('cz')") : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
    try {
      const { Dashboard: CzechDashboard } = await czServer.ssrLoadModule('/src/app/Dashboard.tsx')
      /* Current home: one sidebar menu (5 places — UX-01 groups), one row of head actions. */
      for (const [Component, nav, action, crew] of [[Dashboard, 'Сьогодні', 'Новий об’єкт', 'Графік бригади'], [CzechDashboard, 'Dnes', 'Nová stavba', 'Rozvrh týmu']]) {
        const html = renderToStaticMarkup(createElement(Component, { identity: { tenantId: 'a', companyName: 'Company' }, onSignOut: () => {} }))
        assert.doesNotMatch(html, /section-kicker|0[1-5] \/ (?:ОГЛЯД|PŘEHLED|ACTIONS|PROJECTS|SHIFTS|FINANCE)|id="projects"/)
        assert.match(html, new RegExp(`<span>${nav}</span>`)); assert.match(html, new RegExp(action))
        assert.equal((html.match(/class="nav-item/g) ?? []).length, 5)
        assert.equal((html.match(/class="nav-soon"/g) ?? []).length, 0)
        assert.doesNotMatch(html, />ЩЕ<|>DALŠÍ<|>···</)
        assert.equal((html.match(/class="home-head-actions"/g) ?? []).length, 1); assert.match(html, new RegExp(crew))
        const profile = html.match(/<div class="profile-panel">(.*?)<\/div>/)?.[1]
        assert.ok(profile); assert.equal((profile.match(/<button/g) ?? []).length, 7); assert.match(profile, /ДЕМО і тур|DEMO a prohlídka/); assert.match(profile, /Нова stavba від А до Я|Nová stavba od A do Z/)
        assert.match(profile, /Кабінет власника|Účet majitele/); assert.match(profile, /Відгуки|Napište nám/)
      }
    } finally { await czServer.close() }
  })
  test('plans render approved prices, limits and exactly one selected choice in both languages', () => {
    for (const language of ['ua', 'cz']) for (const [id, price] of [['START', '690'], ['PRO', '1 490'], ['BUSINESS', '2 990']]) {
      const html = renderToStaticMarkup(createElement(Plans, { language, selected: id, onSelect: () => {} }))
      assert.equal((html.match(/type="radio"/g) ?? []).length, 3)
      assert.equal((html.match(/checked=""/g) ?? []).length, 1)
      assert.match(html, new RegExp(`<input(?=[^>]*value="${id}")(?=[^>]*checked)[^>]*>`))
      assert.ok(html.includes(price)); assert.ok(html.includes('690')); assert.ok(html.includes('1 490')); assert.ok(html.includes('2 990'))
      assert.match(html, /1 активна STAVBA|1 aktivní stavba/); assert.match(html, /10 активних STAVBY|10 aktivních staveb/)
      assert.match(html, /добросовісного використання|přiměřeného využití/)
      assert.match(html, /Кошториси|Rozpočty/); assert.match(html, /Працівники та зарплата|Pracovníci a mzdy/); assert.match(html, /Розширена аналітика та AI|Pokročilá analytika a AI/)
      assert.ok(html.includes(`${id} · ${price} Kč`))
      assert.match(html, /Оплата підключається|Platby připravujeme/)
      assert.doesNotMatch(html, /оплату успішно|підписку активовано|payment successful|subscription active/i)
    }
    const dashboard = renderToStaticMarkup(createElement(Dashboard, { identity: { tenantId: 'a', companyName: 'Company' }, onSignOut: () => {} }))
    assert.match(dashboard, /Тарифи/)
  })
  test('owner account shows verified identity and both account entry points', () => {
    const identity = { tenantId: 'tenant-a', companyName: 'VIRASRO', email: 'owner@example.test' }
    for (const language of ['ua', 'cz']) {
      const html = renderToStaticMarkup(createElement(OwnerAccount, { identity, language, client: {}, tab: 'profile', onTab: () => {}, plans: null }))
      assert.match(html, /VIRASRO/); assert.match(html, /owner@example.test/); assert.match(html, /Власник|Vlastník/)
      assert.match(html, /Перевіряємо підписку|Ověřujeme předplatné/)
    }
    const dashboard = renderToStaticMarkup(createElement(Dashboard, { identity, onSignOut: () => {} }))
    assert.match(dashboard, /owner-account-link/); assert.match(dashboard, /Кабінет власника/); assert.match(dashboard, /Вийти/)
  })
  test('account tabs reuse identity, profile editor and selected tariff in UA and CZ', () => {
    const identity = { tenantId: 'tenant-a', companyName: 'VIRASRO', email: 'owner@example.test' }
    for (const language of ['ua', 'cz']) for (const tab of ['profile', 'company', 'plans']) {
      const plans = createElement(Plans, { language, selected: 'BUSINESS', onSelect: () => {} })
      const html = renderToStaticMarkup(createElement(OwnerAccount, { identity, language, client: {}, tab, onTab: () => {}, plans }))
      assert.equal((html.match(/class="owner-account"/g) ?? []).length, 1)
      assert.equal((html.match(/<h1(?:\s|>)/g) ?? []).length, tab === 'plans' ? 2 : 1)
      assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1)
      assert.match(html, /VIRASRO/); assert.match(html, /owner@example.test/)
      assert.match(html, /class="company-profile"/)
      assert.equal(html.includes('class="plans-view"'), tab === 'plans')
      if (tab === 'plans') assert.match(html, /<input(?=[^>]*value="BUSINESS")(?=[^>]*checked)[^>]*>/)
      assert.equal((html.match(/>Кабінет власника<|>Účet majitele</g) ?? []).length, 1)
    }
  })
  test('account and plans cannot render together even if both view flags are set', async () => {
    const viewServer = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'account-view-test', enforce: 'pre', transform(code, id) {
      return id.endsWith('/src/app/Dashboard.tsx') ? code.replace('const [plansView, setPlansView] = useState(false)', 'const [plansView, setPlansView] = useState(true)').replace('const [accountView, setAccountView] = useState(false)', 'const [accountView, setAccountView] = useState(true)') : null
    } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
    try {
      const { Dashboard: AccountDashboard } = await viewServer.ssrLoadModule('/src/app/Dashboard.tsx')
      const html = renderToStaticMarkup(createElement(AccountDashboard, { identity: { tenantId: 'tenant-a', companyName: 'VIRASRO' }, client: {}, onSignOut: () => {} }))
      assert.equal((html.match(/class="owner-account"/g) ?? []).length, 1)
      assert.doesNotMatch(html, /class="plans-view"/)
    } finally { await viewServer.close() }
  })
  test('profile dropdown keeps company, email, tariffs and logout without duplicate account entry', () => {
    const html = renderToStaticMarkup(createElement(Dashboard, { identity: { tenantId: 'a', companyName: 'VIRASRO', email: 'owner@example.test' }, onSignOut: () => {} }))
    const profile = html.match(/<div class="profile-panel">(.*?)<\/div>/)?.[1]
    assert.ok(profile); assert.match(profile, /VIRASRO/); assert.match(profile, /owner@example.test/)
    assert.match(profile, /Тарифи/); assert.match(profile, /Вийти/); assert.match(profile, /Кабінет власника/); assert.match(profile, /Відгуки/); assert.equal((profile.match(/<button/g) ?? []).length, 7); assert.match(profile, /ДЕМО і тур/)
    assert.match(html, /owner-account-link/)
  })
  test('both owner entry handlers use the existing account-opening function', async () => {
    const source = await readFile(new URL('../src/app/Dashboard.tsx', import.meta.url), 'utf8')
    assert.match(source, /owner-account-link" onClick={openOwnerAccount}/)
    assert.match(source, /removeAttribute\('open'\); openOwnerAccount\(\)/)
  })
  test('company profile loads empty, saves with tenant and confirms canonical refetch', async () => {
    let row = null, writes = 0, denied = false
    const client = { from: name => { assert.equal(name, 'tenant_company_profiles'); return {
      select: () => ({ eq: (key, tenant) => { assert.deepEqual([key, tenant], ['tenant_id', 'tenant-a']); return { maybeSingle: async () => ({ data: row, error: null }) } } }),
      upsert: (payload, options) => ({ select: () => ({ single: async () => { writes++; assert.equal(options.onConflict, 'tenant_id'); if (denied) return { data: null, error: new Error('denied') }; row = payload; return { data: { tenant_id: payload.tenant_id }, error: null } } }) })
    } } }
    assert.equal(await readCompanyProfile(client, 'tenant-a'), null)
    const draft = { ...emptyCompanyProfile(), legal_name: '  Company  ', contact_email: 'office@example.test', vat_status: 'PAYER' }
    const saved = await saveCompanyProfile(client, 'tenant-a', draft)
    assert.equal(saved.legal_name, 'Company'); assert.equal(saved.contact_email, 'office@example.test'); assert.equal(saved.vat_status, 'PAYER')
    assert.deepEqual(await readCompanyProfile(client, 'tenant-a'), saved)
    denied = true; await assert.rejects(saveCompanyProfile(client, 'tenant-a', draft)); assert.equal(writes, 2)
    row = { ...row, tenant_id: 'tenant-b' }; await assert.rejects(readCompanyProfile(client, 'tenant-a'))
  })
  test('developer grant has localized source label without invented payment status', () => {
    assert.equal(developerGrantLabel('ua'), 'Доступ розробника')
    assert.equal(developerGrantLabel('cz'), 'Vývojářský přístup')
  })
  test('subscription lookup is tenant-scoped and fails closed on error or unknown shape', async () => {
    const make = (data, error = null) => ({ from: table => { assert.equal(table, 'tenant_developer_subscriptions'); return { select: columns => { assert.equal(columns, '*'); return { eq: async (key, value) => { assert.deepEqual([key, value], ['tenant_id', 'tenant-a']); return { data, error } } } } } } })
    assert.deepEqual(await readDeveloperSubscription(make([{ tenant_id: 'tenant-a', plan_code: 'PRO', source: 'DEVELOPER_GRANT' }]), 'tenant-a'), { plan: 'PRO', source: 'DEVELOPER_GRANT', status: null })
    assert.equal(await readDeveloperSubscription(make([]), 'tenant-a'), null)
    await assert.rejects(readDeveloperSubscription(make(null, new Error('denied')), 'tenant-a'))
    await assert.rejects(readDeveloperSubscription(make([{ bad: true }]), 'tenant-a'))
    await assert.rejects(readDeveloperSubscription(make([{ tenant_id: 'tenant-b', plan_code: 'PRO', source: 'DEVELOPER_GRANT' }]), 'tenant-a'))
    await assert.rejects(readDeveloperSubscription(make([{ tenant_id: 'tenant-a', plan_code: 'PRO', source: 'OTHER' }]), 'tenant-a'))
  })
  test('developer grant and RPC require approved identity and canonical refetch', async () => {
    let revoked = null, rpcError = null, saved = 'BUSINESS', calls = 0
    const client = { auth: { getUser: async () => ({ data: { user: { id: 'user-a' } }, error: null }) },
      from: table => table === 'developer_plan_authorizations' ? { select: () => ({ eq: () => ({ eq: async () => ({ data: [{ tenant_id: 'tenant-a', user_id: 'user-a', revoked_at: revoked }], error: null }) }) }) } : { select: () => ({ eq: async () => ({ data: [{ tenant_id: 'tenant-a', plan_code: saved, source: 'DEVELOPER_GRANT' }], error: null }) }) },
      rpc: async (name, params) => { calls++; assert.equal(name, 'activate_developer_plan'); assert.deepEqual(params, { p_tenant_id: 'tenant-a', p_plan_code: 'BUSINESS' }); return { data: [{ tenant_id: 'tenant-a', plan_code: 'BUSINESS', source: 'DEVELOPER_GRANT' }], error: rpcError } } }
    assert.equal(await readDeveloperAuthorization(client, 'tenant-a', 'user-a'), true)
    assert.equal((await activateDeveloperPlan(client, 'tenant-a', 'BUSINESS', 'user-a')).plan, 'BUSINESS')
    saved = 'START'; await assert.rejects(activateDeveloperPlan(client, 'tenant-a', 'BUSINESS', 'user-a'))
    rpcError = new Error('denied'); await assert.rejects(activateDeveloperPlan(client, 'tenant-a', 'BUSINESS', 'user-a'))
    revoked = '2026-01-01'; const before = calls
    assert.equal(await readDeveloperAuthorization(client, 'tenant-a', 'user-a'), false)
    await assert.rejects(activateDeveloperPlan(client, 'tenant-a', 'BUSINESS', 'user-a')); assert.equal(calls, before)
    await assert.rejects(activateDeveloperPlan(client, 'tenant-b', 'BUSINESS', 'user-a'))
  })
  test('projects create, list and reopen use verified tenant and saved UUID', async () => {
    const rows = []
    const c = { from: table => {
      assert.equal(table, 'projects')
      return {
        insert: value => ({ select: () => ({ single: async () => { const row = { ...value, id: 'saved-id', state: 'DRAFT' }; rows.push(row); return { data: row, error: null } } }) }),
        select: () => ({ eq: (key, tenant) => { assert.equal(key, 'tenant_id'); assert.equal(tenant, 'tenant-a'); return {
          order: async () => ({ data: rows, error: null }),
          eq: (column, id) => { assert.equal(column, 'id'); return { maybeSingle: async () => ({ data: rows.find(row => row.id === id) ?? null, error: null }) } }
        } } })
      }
    } }
    assert.deepEqual(await listProjects(c, 'tenant-a'), [])
    const saved = await createProject(c, 'tenant-a', '  Project  ', '  Customer  ')
    assert.equal(saved.name, 'Project'); assert.equal(saved.customer_name, 'Customer')
    assert.deepEqual(await listProjects(c, 'tenant-a'), [saved])
    assert.deepEqual(await readProject(c, 'tenant-a', 'saved-id'), saved)
    await assert.rejects(readProject(c, 'tenant-a', 'missing'))
    await assert.rejects(createProject(c, 'tenant-a', '  ', ''))
  })
  test('project failures and mismatched tenant cannot return success', async () => {
    const fail = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: null, error: new Error('denied') }) }) }), insert: () => ({ select: () => ({ single: async () => ({ data: null, error: new Error('failed') }) }) }) }) }
    await assert.rejects(listProjects(fail, 'tenant-a'))
    await assert.rejects(createProject(fail, 'tenant-a', 'Project', ''))
    const wrong = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [{ id: 'x', tenant_id: 'tenant-b', name: 'Other', customer_name: null, state: 'DRAFT' }], error: null }) }) }) }) }
    await assert.rejects(listProjects(wrong, 'tenant-a'))
  })
  test('delete confirmation displays exact project and no deletion occurs while rendering', () => {
    let calls = 0
    const project = { id: 'project-a', tenant_id: 'tenant-a', name: 'Назва A', customer_name: null, state: 'DRAFT' }
    for (const language of ['ua', 'cz']) {
      const html = renderToStaticMarkup(createElement(DeleteProjectDialog, { project, language, busy: false, error: null, eligible: true, onCancel: () => {}, onConfirm: () => { calls++ } }))
      assert.match(html, /Назва A/); assert.match(html, /<dialog/); assert.match(html, /aria-labelledby/)
    }
    assert.equal(calls, 0)
  })
  test('delete confirmation warns about cascading data and supports an eligible draft', () => {
    const project = { id: 'p', tenant_id: 't', name: 'Site', customer_name: null, state: 'DRAFT' }
    const html = renderToStaticMarkup(createElement(DeleteProjectDialog, { project, language: 'ua', busy: false, error: null, eligible: true, onCancel() {}, onConfirm() {} }))
    assert.match(html, /імпортовані Excel-дані та робочий кошторис/)
    assert.match(html, /<button[^>]*class="delete-project-button"[^>]*>ВИДАЛИТИ<\/button>/)
    assert.doesNotMatch(html, /безпечний захист/)
  })
  test('activation form waits for existing request lookup', () => {
    for (const language of ['ua', 'cz']) {
      const html = renderToStaticMarkup(createElement(CompanyActivationForm, { language, client: {} }))
      assert.doesNotMatch(html, /type="submit"/)
    }
  })
  test('activation reads own request and inserts only verified identity and trimmed name', async () => {
    let saved = null
    const c = { auth: { getUser: async () => ({ data: { user: { id: 'user-a' } }, error: null }) }, from: table => {
      assert.equal(table, 'company_activation_requests')
      return { select: cols => { assert.equal(cols, 'company_name,status'); return { eq: (key, id) => { assert.deepEqual([key, id], ['requester_user_id', 'user-a']); return { maybeSingle: async () => ({ data: saved, error: null }) } } } },
        insert: async value => { assert.deepEqual(value, { requester_user_id: 'user-a', company_name: 'Acme' }); saved = { company_name: value.company_name, status: 'PENDING' }; return { error: null } } }
    } }
    assert.equal(await readActivationRequest(c), null)
    assert.deepEqual(await submitActivationRequest(c, '  Acme  '), { company_name: 'Acme', status: 'PENDING' })
    assert.deepEqual(await readActivationRequest(c), saved)
    await assert.rejects(submitActivationRequest(c, '   '))
  })
  test('authentication, insert and read failures never return success', async () => {
    await assert.rejects(readActivationRequest({ auth: { getUser: async () => ({ data: { user: null }, error: null }) } }))
    const c = { auth: { getUser: async () => ({ data: { user: { id: 'user-a' } }, error: null }) }, from: () => ({
      insert: async () => ({ error: new Error('denied') }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: new Error('network') }) }) })
    }) }
    await assert.rejects(submitActivationRequest(c, 'Acme'))
    await assert.rejects(readActivationRequest(c))
  })
  function client({ user = { id: 'user-a', email: 'owner@example.test' }, authError = null, rows = [], dbError = null, tenant = { name: 'Company A' }, tenantError = null } = {}) {
    let filter
    let tenantFilter
    return { auth: { getUser: async () => ({ data: { user }, error: authError }) }, from: table => {
      if (table === 'tenants') return { select: columns => { assert.equal(columns, 'name'); return { eq: (key, value) => { tenantFilter = [key, value]; return { maybeSingle: async () => ({ data: tenant, error: tenantError }) } } } } }
      assert.equal(table, 'tenant_members'); return { select: columns => { assert.equal(columns, 'role,tenant_id'); return { eq: async (key, value) => { filter = [key, value]; return { data: rows, error: dbError } } } } }
    }, getFilter: () => filter, getTenantFilter: () => tenantFilter }
  }
  test('missing configuration always fails closed', () => {
    assert.equal(authView(false, 'owner'), 'config')
    const html = renderToStaticMarkup(createElement(App))
    assert.match(html, /Вхід наразі недоступний/); assert.doesNotMatch(html, /Все під контролем/)
  })
  test('verified owner, no membership, and non-owner remain distinct', async () => {
    const owner = client({ rows: [{ role: 'OWNER', tenant_id: 'tenant-a' }] })
    assert.deepEqual(await resolveAccess(owner), { state: 'owner', identity: { tenantId: 'tenant-a', userId: 'user-a', companyName: 'Company A', email: 'owner@example.test' } }); assert.deepEqual(owner.getFilter(), ['user_id', 'user-a']); assert.deepEqual(owner.getTenantFilter(), ['id', 'tenant-a'])
    assert.deepEqual(await resolveAccess(client()), { state: 'noCompany' })
    assert.deepEqual(await resolveAccess(client({ rows: [{ role: 'WORKER' }] })), { state: 'forbidden' })
  })
  test('membership or auth errors never become no-company', async () => {
    assert.deepEqual(await resolveAccess(client({ dbError: { message: 'denied' }, rows: null })), { state: 'error' })
    assert.deepEqual(await resolveAccess(client({ rows: [{ role: null }] })), { state: 'error' })
    assert.deepEqual(await resolveAccess(client({ authError: { name: 'NetworkError' } })), { state: 'error' })
    assert.deepEqual(await resolveAccess(client({ user: null, authError: { name: 'AuthSessionMissingError' } })), { state: 'login' })
    assert.deepEqual(await resolveAccess(client({ rows: [{ role: 'OWNER', tenant_id: 'tenant-a' }], tenantError: { message: 'denied' } })), { state: 'error' })
    assert.deepEqual(await resolveAccess(client({ rows: [{ role: 'OWNER', tenant_id: 'a' }, { role: 'OWNER', tenant_id: 'b' }] })), { state: 'error' })
  })
  test('logout or a later tenant lookup prevents a stale identity from committing', () => {
    const tracker = { current: 1 }
    let result = { state: 'loading' }
    const set = value => { result = value }
    const old = { state: 'owner', identity: { tenantId: 'a', companyName: 'Company A' } }
    tracker.current++
    commitAccess(tracker, 1, set, old)
    assert.deepEqual(result, { state: 'loading' })
    commitAccess(tracker, 2, set, { state: 'owner', identity: { tenantId: 'b', companyName: 'Company B' } })
    commitAccess(tracker, 1, set, old)
    assert.equal(result.identity.companyName, 'Company B')
  })
  test('loading and login are never owner', () => {
    assert.equal(authView(true, 'loading'), 'loading'); assert.equal(authView(true, 'login'), 'login')
  })
} finally { await server.close() }
