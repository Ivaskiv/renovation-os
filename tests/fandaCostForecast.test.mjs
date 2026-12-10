import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const row = (description, quantity, rate, purchaser = '') => ({ id: 1, description, quantity, rate, purchaser, unit: '' })
const rows = { work: [{...row('work','1','100'),costs:{materials:'0',delivery:'0',labor:'0',other:'0'},materialPayer:'contractor'}], labor: [row('worker', '10', '150')], materials: [row('material', '2', '100', 'contractor'), row('client', '1', '999', 'client')], transport: [row('delivery', '', '50')], other: [row('other', '', '25')] }
const extras = { equipment: '30', subcontracting: '40', overhead: '60', reserve: '70', target: '20' }

test('forecast uses calculator costs once, adds named costs, and keeps incomplete data unknown', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { projectForecast, expectedProfit, margin, materialReviewKey } = await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
    const review = materialReviewKey(rows)
    assert.equal(projectForecast(rows, extras, review), 197500n)
    assert.equal(expectedProfit(300000n, projectForecast(rows, extras, review)), 102500n)
    assert.equal(margin(102500n, 300000n), '34,17 %')
    assert.equal(projectForecast(rows, { ...extras, reserve: '' }), null)
    assert.equal(projectForecast({ ...rows, labor: [] }, extras), null)
    assert.equal(projectForecast({ ...rows, labor: [row('worker', '', '150')] }, extras), null)
    assert.equal(projectForecast(rows, { ...extras, equipment: '-1' }), null)
    assert.equal(margin(0n, 0n), null)
  } finally { await server.close() }
})

test('forecast modal exposes missing actuals, DPH and explicit close control', async () => {
  const server = await createServer({ configFile: false, plugins: [{ name: 'forecast-fixture', enforce: 'pre', transform(code, id) {
    if (!id.endsWith('/src/features/estimates/components/EstimateWorkspace.tsx')) return null
    return code.replace('const [forecastOpen, setForecastOpen] = useState(false)', 'const [forecastOpen, setForecastOpen] = useState(true)').replace("useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('loading')", "useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('dirty')")
  } }], server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { Calculator } = await server.ssrLoadModule('/src/features/estimates/components/EstimateWorkspace.tsx')
    const html = renderToStaticMarkup(createElement(Calculator, { language: 'ua', client: {}, tenantId: 't', projectId: 'p', projectName: 'Test', customerName: null, companyName: '', workspaceView: 'estimate' }))
    assert.match(html, /<dialog[^>]*aria-labelledby="forecast-title"/)
    assert.match(html, /aria-label="Закрити"/)
    assert.doesNotMatch(html, /Фактичні витрати/)
    assert.match(html, /ПДВ не розраховується/)
    assert.match(html, /ЗАСТОСУВАТИ/)
  } finally { await server.close() }
})

test('forecast opens, retains edits after closing, and saves through the working estimate', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { pathToFileURL } = await import('node:url')
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-cost.html`)
    await page.locator('.estimate-financial-settings > summary').click()
    await page.getByRole('button', { name: 'РЕДАГУВАТИ ВИТРАТИ' }).click()
    const dialog = page.getByRole('dialog', { name: 'Прогноз витрат' })
    await dialog.getByLabel('Обладнання, Kč').fill('123')
    assert.equal(await page.evaluate(() => !!window.saved), false)
    await dialog.getByRole('button', { name: 'ЗАСТОСУВАТИ' }).click()
    assert.equal(await dialog.count(), 0)
    await page.getByRole('button', { name: 'РЕДАГУВАТИ ВИТРАТИ' }).click()
    assert.equal(await dialog.getByLabel('Обладнання, Kč').inputValue(), '123')
    await dialog.press('Escape')
    assert.equal(await dialog.count(), 0)
    await page.getByRole('button', { name: 'ЗБЕРЕГТИ', exact: true }).click()
    await page.waitForFunction(() => window.saved)
    assert.equal(await page.evaluate(() => window.saved.p_document.costForecast.equipment), '123')
  } finally { await browser?.close(); await server.close() }
})
