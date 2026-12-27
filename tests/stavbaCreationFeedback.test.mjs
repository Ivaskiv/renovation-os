import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const project = { id: 'one', tenant_id: 'tenant', name: 'Original', customer_name: null, state: 'DRAFT' }
const hooks = `export const useEffect = () => {}; export const useCallback = fn => fn; export const useId = () => 'fixture-id'; export const useRef = value => ({ current: value }); export const useState = value => [typeof value === 'function' ? value() : value, next => globalThis.__stavbaStates.push(next)]`
const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'creation-feedback-boundary', enforce: 'pre', resolveId(id) { if (id === 'virtual:stavba-hooks') return '\0stavba-hooks' }, load(id) { if (id === '\0stavba-hooks') return hooks }, transform(code, id) {
  if (!id.endsWith('/src/features/projects/ProjectsPanel.tsx')) return null
  return code.replace(/import \{([^}]*)\} from 'react'/, "import {$1} from 'virtual:stavba-hooks'").replace('function CreationChoices(', 'export function CreationChoices(').replace('useState<Project | null>(null)\n  const [deleteError', `useState<Project | null>(${JSON.stringify(project)})\n  const [deleteError`)
} }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { CreationChoices, ProjectsPanel } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
  test('creation cards invoke their existing distinct methods and disclose unavailable URL connection', () => {
    const chosen = []
    const tree = CreationChoices({ language: 'ua', selected: null, onSelect: value => chosen.push(value) })
    for (const button of tree.props.children) button.props.onClick()
    assert.deepEqual(chosen, ['manual', 'url', 'xlsx'])
    const html = renderToStaticMarkup(createElement(CreationChoices, { language: 'ua', selected: null, onSelect() {} }))
    assert.match(html, /Вставте посилання на Google Sheets/)
    assert.match(html, /data-method="xlsx"/)
  })
  test('selector closes without mutation and has no standalone cancel control', () => {
    globalThis.__stavbaStates = []
    let closed = 0
    const tree = ProjectsPanel({ client: {}, tenantId: 'tenant', userId: 'owner', companyName: '', language: 'ua', openForm: true, closeForm() { closed++ }, route: { section: 'projects', projectId: null, workspace: 'estimate', invalid: false }, onRoute() {}, onDeleted() {} })
    const panel = tree.props.children[0]
    const header = panel.props.children[0]
    assert.equal(header.props.children[0].type, 'div')
    assert.equal(header.props.children[1].props['aria-label'], 'Закрити')
    header.props.children[1].props.onClick()
    assert.equal(closed, 1)
    assert.equal(panel.props.children.some(child => child?.type === 'button' && child.props.children === 'СКАСУВАТИ'), false)
  })
  test('delete feedback uses captured project and only follows confirmed server deletion', async () => {
    for (const result of ['success', 'empty', 'error']) {
      globalThis.__stavbaStates = []
      let release, deleted = []
      const pending = new Promise(resolve => { release = resolve })
      const chain = { eq() { return chain }, select() { return { maybeSingle: () => pending } } }
      const client = { auth: { getUser: async () => ({ data: { user: { id: 'owner' } }, error: null }) }, from: () => ({ delete: () => chain, select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) }) }
      const tree = ProjectsPanel({ client, tenantId: 'tenant', userId: 'owner', companyName: '', language: 'ua', openForm: false, closeForm() {}, route: { section: 'projects', projectId: null, workspace: 'estimate', invalid: false }, onRoute() {}, onDeleted(id) { deleted.push(id) } })
      const dialog = tree.props.children.find(child => child?.type?.name === 'DeleteProjectDialog')
      dialog.props.onCancel()
      assert.equal(globalThis.__stavbaStates.some(value => value?.name), false)
      dialog.props.onConfirm()
      await new Promise(resolve => setImmediate(resolve))
      release(result === 'success' ? { data: project, error: null } : result === 'empty' ? { data: null, error: null } : { data: null, error: new Error('denied') })
      await new Promise(resolve => setImmediate(resolve))
      assert.deepEqual(globalThis.__stavbaStates.filter(value => value?.name), result === 'success' ? [{ id: 'one', name: 'Original' }] : [])
      assert.deepEqual(deleted, result === 'success' ? ['one'] : [])
    }
  })
  test('theme supplies a green Excel icon, responsive layout and timed dismissible feedback', async () => {
    const [theme, css, panel] = await Promise.all(['src/theme.css', 'src/App.css', 'src/features/projects/ProjectsPanel.tsx'].map(path => readFile(path, 'utf8')))
    assert.match(theme, /--creation-excel-icon:\s*var\(--success\)/)
    assert.match(css, /data-method=xlsx\]\s*\.creation-icon\{color:var\(--creation-excel-icon\)/)
    assert.match(css, /max-width:680px[^]*?creation-methods\{grid-template-columns:1fr/)
    assert.match(panel, /setTimeout\(\(\) => setDeleted\(null\), 4500\)/)
    assert.match(panel, /STAVBA «\$\{deleted\.name\}» видалена/)
    assert.doesNotMatch(panel, /ОБ'ЄКТ ВИДАЛЕНО/)
  })
} finally { await server.close() }
