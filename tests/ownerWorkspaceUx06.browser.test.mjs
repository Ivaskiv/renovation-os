import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('owner workspace keeps data and shows compact details and accurate review', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(5000)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&lang=${lang}&project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5`)
      await page.getByRole('button', { name: ua ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR' }).click()
      assert.equal(await page.locator('.estimate-owner-summary').count(), 1)
      assert.equal(await page.locator('.estimate-project-info').count(), 0)
      assert.ok((await page.locator('tr[data-work-id]').first().boundingBox()).height <= 60)
      await page.screenshot({ path: `/tmp/renovation_ux06_default_${lang}_${width}.png`, fullPage: true })
      assert.match(await page.locator('.estimate-tax-summary output').innerText(), /162[\s\u00a0\u202f]?105/)
      const review = page.locator('details.owner-review'); assert.equal(await review.getAttribute('open'), null)
      await review.locator(':scope > summary').click()
      assert.equal(await review.getByRole('heading', { name: ua ? 'Структура кошторису' : 'Struktura rozpočtu' }).count(), 0)
      assert.equal(await page.locator('.estimate-price-margin').isVisible(), true)
      const prepare = page.locator('details.owner-preparation'); assert.equal(await prepare.getAttribute('open'), null)
      assert.match(await prepare.locator(':scope > summary').innerText(), ua ? /Перевірки · [0-7] із 7/ : /Kontroly · [0-7] ze 7/)
      assert.equal(await page.locator('.estimate-cost-inputs .calculator-row:visible').count(), 0)
      assert.equal(await page.locator('details.work-cost-detail').count(), 0)
      const first = page.locator('tr[data-work-id]').first(); await first.locator('.estimate-row-edit').click()
      let details = page.getByRole('dialog'); assert.equal(await details.locator('.selected-work-cost').count(), 1)
      await details.locator('.selected-work-cost button').filter({ hasText: '—' }).first().click()
      const dialog = page.getByRole('dialog'); await dialog.getByLabel(ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč').fill('100'); await dialog.getByRole('button', { name: ua ? 'ЗАСТОСУВАТИ' : 'POUŽÍT' }).click()
      await first.locator('.estimate-row-edit').click(); details = page.getByRole('dialog')
      assert.match(await details.locator('.selected-work-cost').innerText(), /100/)
      await details.getByRole('button', { name: ua ? 'Закрити' : 'Zavřít' }).click()
      await page.locator('.estimate-disclosure-header .save-state').click(); await page.waitForFunction(() => window.saved?.revision === 3)
      assert.equal(await page.evaluate(() => window.saved.document.rows.work[0].costs.materials), '100')
      const savedOriginal = await page.evaluate(() => window.saved.document.rows.work.find(row => row.stableId === 'row:1da2ee84-42e0-4105-ba7c-efc9b99c1a6f'))
      assert.deepEqual([savedOriginal.description, savedOriginal.quantity, savedOriginal.rate, savedOriginal.unit], ['uklid stavby', '44', '300', 'hod.'])
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.screenshot({ path: `/tmp/renovation_ux06_${lang}_${width}.png`, fullPage: true })
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
