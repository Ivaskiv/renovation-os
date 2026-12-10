import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('wizard and margin reflect saved inputs in Ukrainian and Czech', async () => {
  const row = { id: 1, kind: 'item', description: 'Work', quantity: '1', unit: 'm', rate: '1000', purchaser: '', source: { row: 1, type: 'ITEM' } }
  const rows = { work: [row], labor: [{ id: 2, description: 'worker', quantity: '1', rate: '500', purchaser: '', unit: '' }], materials: [{ id: 3, description: 'm', quantity: '1', rate: '0', purchaser: 'contractor', unit: '' }], transport: [{ id: 4, description: 't', quantity: '', rate: '0', purchaser: '', unit: '' }], other: [{ id: 5, description: 'o', quantity: '', rate: '0', purchaser: '', unit: '' }] }
  const document = { version: 1, contractPrice: '1000', rows, costForecast: { equipment: '0', subcontracting: '0', overhead: '0', reserve: '0' }, source: { preview: { rows: [{ number: 1, issues: ['missingValues'] }] } } }
  const server = await createServer({ configFile: false, plugins: [{ name: 'fanda-ui-02', enforce: 'pre', transform(code, id) {
    if (!id.endsWith('/src/features/estimates/components/EstimateWorkspace.tsx')) return null
    return code.replace("useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('loading')", "useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('saved')")
      .replace('useState<WorkingEstimate>(() => emptyEstimate())', 'useState<WorkingEstimate>(() => globalThis.__ui02.document)')
      .replace('useState<Record<CostSection, DraftRow[]>>({ work: [], labor: [], materials: [], transport: [], other: [] })', 'useState<Record<CostSection, DraftRow[]>>(globalThis.__ui02.document.rows)')
      .replace('useState<Record<string, string>>({})', 'useState<Record<string, string>>(globalThis.__ui02.document.costForecast ?? {})')
      .replace("const [contractPrice, setContractPrice] = useState('')", 'const [contractPrice, setContractPrice] = useState(globalThis.__ui02.document.contractPrice)')
      .replace('const [revision, setRevision] = useState(0)', 'const [revision, setRevision] = useState(globalThis.__ui02.revision)')
      .replace("useState('25')", "useState(globalThis.__ui02.target)")
  } }], server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { Calculator } = await server.ssrLoadModule('/src/features/estimates/components/EstimateWorkspace.tsx')
    const render = (language, customerName = 'Client') => renderToStaticMarkup(createElement(Calculator, { language, client: {}, tenantId: 't', projectId: 'p', projectName: 'Test', customerName, companyName: '', workspaceView: 'estimate' }))
    for (const language of ['ua', 'cz']) {
      for (const target of ['15', '20', '25', '30']) {
        globalThis.__ui02 = { document, revision: 1, target }
        const html = render(language)
        assert.match(html, new RegExp(`checked="" value="${target}"`))
        assert.match(html, new RegExp(`>${Number(target) * 10},00`))
        assert.match(html, /50,00 %/)
        const summary = html.split('<details class="estimate-owner-summary"')[1].split('</details>')[0]
        assert.match(summary, language === 'ua' ? /Матеріали підрядника/ : /Materiál dodavatele/)
        assert.doesNotMatch(summary, language === 'ua' ? /Усі матеріали/ : /Veškerý materiál/)
        assert.match(html, language === 'ua' ? /Крок 2 з 7/ : /Krok 2 ze 7/)
        assert.match(html, language === 'ua' ? /ПЕРЕВІРИТИ РЯДОК/ : /ZKONTROLOVAT ŘÁDEK/)
        assert.match(html, /aria-current="step"/)
      }
      globalThis.__ui02 = { document: { ...document, contractPrice: '', costForecast: {} }, revision: 0, target: '25' }
      const missing = render(language, null)
      assert.match(missing, language === 'ua' ? /Не вказано договірну ціну/ : /Chybí smluvní cena/)
      assert.match(missing, language === 'ua' ? /Не заповнено прогноз витрат/ : /Chybí prognóza nákladů/)
      assert.match(missing, language === 'ua' ? /Крок 1 з 7/ : /Krok 1 ze 7/)
      globalThis.__ui02 = { document: { ...document, source: null }, revision: 1, target: '25' }
      const blocked = render(language)
      assert.match(blocked, /<button type="button" class="new-project-button" disabled=""/)
    }
  } finally { delete globalThis.__ui02; await server.close() }
})
