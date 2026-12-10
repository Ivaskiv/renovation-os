import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('group actions preserve source and save associations in both languages and viewports', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const [width, lang] of [[1440, 'ua'], [390, 'ua'], [1440, 'cz'], [390, 'cz']]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?lang=${lang}`)
      const sheet = page.locator('.estimate-sheet'), group = sheet.locator('tbody').first()
      await group.waitFor(); await group.locator('.estimate-group-toggle').click()
      assert.equal(await sheet.locator('.estimate-group-heading').count(), 1)
      assert.equal(await group.locator('.estimate-category-cell').count(), 1)
      assert.equal(await group.locator('tr').count(), 5)
      assert.equal(await page.locator('.estimate-tax-summary output').innerText(), '400,00 Kč')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await group.locator('.estimate-group-toggle').click(); assert.equal(await group.locator('tr').count(), 1)
      await group.locator('.estimate-group-toggle').click(); assert.equal(await group.locator('tr').count(), 5)
      assert.equal(await group.locator('input').nth(1).inputValue(), 'First')
      await group.locator('.estimate-group-add').click()
      assert.equal(await group.locator('tr').count(), 6)
      assert.equal(await page.locator('.estimate-tax-summary output').innerText(), '—')
      const added = group.locator('tr').nth(3)
      await added.locator('input').nth(0).fill('Added')
      await added.locator('input').nth(1).fill('50')
      await added.locator('input').nth(2).fill('2')
      await added.locator('input').nth(3).fill('m')
      assert.equal(await page.locator('.estimate-tax-summary output').innerText(), '500,00 Kč')
      await page.getByRole('button', { name: lang === 'ua' ? 'ЗБЕРЕГТИ' : 'ULOŽIT', exact: true }).click()
      const saved = await page.evaluate(() => window.saved)
      assert.deepEqual(saved.document.rows.work.map(row => row.source?.groupKey ?? null), ['wall-key', 'wall-key', null, 'wall-key'])
      assert.equal(saved.document.rows.work[2].category, 'Walls')
      assert.deepEqual(saved.document.rows.work.slice(0, 2).map(row => [row.description, row.rate, row.quantity]), [['First', '100', '2'], ['Second', '100', '2']])
      await page.reload(); await page.locator('.estimate-sheet tbody').first().waitFor(); await page.locator('.estimate-group-toggle').first().click()
      assert.equal(await page.locator('.estimate-group-heading').count(), 1)
      assert.equal(await page.locator('.estimate-sheet tbody').first().locator('tr').count(), 6)
      assert.equal(await page.locator('.estimate-tax-summary output').innerText(), '500,00 Kč')
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
