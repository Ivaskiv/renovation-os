import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const skip = !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false
test('DNA page CZ filter and empty state; translated object inputs preserve the source on save', { skip }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true, args: ['--no-sandbox'] })
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const base = `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/object-parity01.html`
    await page.goto(base + '?dna=0#dna')
    await page.locator('.dna-empty').waitFor()
    await page.locator('.languages button').filter({ hasText: 'CZ' }).click()
    assert.equal(await page.locator('.dna-heading h1').innerText(), 'Slovník DNA')
    await page.goto(base + '?dna=1#dna')
    await page.locator('.dna-table tbody tr').first().waitFor()
    assert.equal(await page.locator('.dna-table tbody tr').count(), 3)
    await page.locator('.languages button').filter({ hasText: 'CZ' }).click()
    await page.getByRole('button', { name: 'Bez překladu', exact: true }).click()
    assert.equal(await page.locator('.dna-table tbody tr').count(), 1)
    await page.getByRole('button', { name: 'Neověřené', exact: true }).click()
    assert.equal(await page.locator('.dna-table tbody tr').count(), 2)
    await page.getByRole('searchbox').fill('Odstranění')
    assert.equal(await page.locator('.dna-table tbody tr').count(), 1)
    await page.getByRole('button', { name: /Přeložit nepřeložené/ }).click()
    await page.getByText('Překlad AI není nastaven', { exact: true }).waitFor()
    await page.goto(base + '?dna=1#projects?project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5&tab=estimate')
    await page.locator('.object-screen .rail').waitFor()
    await page.locator('.languages button').filter({ hasText: 'CZ' }).click()
    const group = page.locator('.ghead input').first()
    await page.waitForFunction(() => document.querySelector('.ghead input')?.value === 'Demolice a příprava')
    await group.focus()
    assert.equal(await group.inputValue(), 'Демонтаж і підготовка')
    await group.blur()
    assert.equal(await group.inputValue(), 'Demolice a příprava')
    await page.locator('.c-qty input').first().fill('21')
    await page.waitForFunction(() => window.saves.some(s => s.name === 'save_project_working_estimate'))
    const saved = await page.evaluate(() => window.saves.find(s => s.name === 'save_project_working_estimate').params.p_document)
    assert.equal(saved.rows.work[0].description, 'Демонтаж і підготовка')
    assert.equal(saved.rows.work[1].description, 'Демонтаж старої плитки')
    assert.equal(saved.rows.work[1].quantity, '21')
    await page.close()
  } finally { await browser?.close(); await server.close() }
})
