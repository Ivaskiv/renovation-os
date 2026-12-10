import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('row details and materials remain contextual without duplicate estimate tables', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(5000)
      const duplicateKeys = []; page.on('console', msg => { if (/same key|unique.*key/i.test(msg.text())) duplicateKeys.push(msg.text()) })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&lang=${lang}&project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5`)
      await page.getByRole('button', { name: ua ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR' }).click()
      assert.equal(await page.locator('details.work-cost-detail, .estimate-analysis-scroll').count(), 0)
      const rows = page.locator('tr[data-work-id]'); assert.equal(await rows.count(), 12)
      assert.match(await page.locator('.estimate-tax-summary output').innerText(), /162[\s\u00a0\u202f]?105/)
      const ids = await rows.evaluateAll(els => els.map(el => el.dataset.workId))
      const row = rows.nth(1), name = await row.locator('td:first-child input').inputValue()
      await row.locator('.estimate-row-edit').click()
      let dialog = page.getByRole('dialog'); assert.match(await dialog.innerText(), new RegExp(name))
      await dialog.getByRole('button', { name: ua ? 'РЕДАГУВАТИ РОБОТУ' : 'UPRAVIT PRÁCI' }).click()
      dialog = page.getByRole('dialog'); const storedName = await dialog.locator('.work-edit-description input').first().inputValue()
      await dialog.getByRole('button', { name: ua ? 'СКАСУВАТИ' : 'ZRUŠIT' }).click()
      await row.locator('.estimate-material-link').click(); dialog = page.getByRole('dialog')
      const input = dialog.getByLabel(ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč'), original = await input.inputValue()
      await input.fill('321'); await dialog.getByRole('button', { name: ua ? 'СКАСУВАТИ' : 'ZRUŠIT' }).click()
      await row.locator('.estimate-material-link').click(); dialog = page.getByRole('dialog')
      assert.equal(await dialog.getByLabel(ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč').inputValue(), original)
      await dialog.getByLabel(ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč').fill('321')
      await dialog.getByRole('button', { name: ua ? 'ЗАСТОСУВАТИ' : 'POUŽÍT' }).click()
      assert.deepEqual(await rows.evaluateAll(els => els.map(el => el.dataset.workId)), ids)
      assert.match(await page.locator('.estimate-tax-summary output').innerText(), /162[\s\u00a0\u202f]?105/)
      await page.locator('.estimate-disclosure-header .save-state').click(); await page.waitForFunction(() => window.saved?.revision === 3)
      const saved = await page.evaluate(() => window.saved.document.rows)
      assert.equal(saved.work.length, 12); assert.equal(saved.work[1].description, storedName); assert.equal(saved.work[1].costs.materials, '321'); assert.equal(saved.materials.length, 4)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      assert.deepEqual(duplicateKeys, [])
      await page.screenshot({ path: `/tmp/renovation_duplicates01_${lang}_${width}.png`, fullPage: true }); await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
