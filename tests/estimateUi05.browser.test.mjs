import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('illustrative expense rows remain separate and calculator changes only on confirm', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(4000)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&briefInfo&lang=${lang}&project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5`)
      await page.getByRole('button', { name: ua ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR' }).click()
      const work = page.locator('tr[data-work-id]'); assert.equal(await work.count(), 12)
      const total = page.locator('.estimate-tax-summary output'); assert.match(await total.innerText(), /162[\s\u00a0\u202f]?105/)
      await page.getByLabel(ua ? "Площа об'єкта (м²)" : 'Plocha objektu (m²)').waitFor()
      assert.match(await page.locator('.estimate-project-info').innerText(), /39/); assert.match(await page.locator('.estimate-project-info').innerText(), /2026-12-01/); assert.match(await page.locator('.estimate-project-info').innerText(), /2027-02-01/)
      assert.equal(await page.locator('[data-sample-cost]').count(), 11)
      await page.getByRole('button', { name: ua ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR' }).click()
      assert.equal(await page.locator('[data-sample-cost]').count(), 11)
      assert.equal(await work.count(), 12); assert.match(await total.innerText(), /162[\s\u00a0\u202f]?105/)
      const first = work.first()
      await first.locator('.estimate-material-link').click()
      let dialog = page.getByRole('dialog'); await dialog.getByLabel(ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč').fill('100')
      await dialog.getByRole('button', { name: ua ? 'СКАСУВАТИ' : 'ZRUŠIT' }).click()
      await first.locator('.estimate-material-link').click(); dialog = page.getByRole('dialog'); assert.equal(await dialog.getByLabel(ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč').inputValue(), '')
      await dialog.getByLabel(ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč').fill('100'); await dialog.getByRole('button', { name: ua ? 'ЗАСТОСУВАТИ' : 'POUŽÍT' }).click()
      await page.locator('.estimate-disclosure-header .save-state').click(); await page.waitForFunction(() => window.saved?.revision === 3)
      const saved = await page.evaluate(() => window.saved.document.rows)
      assert.equal(saved.work.length, 12); assert.equal(saved.materials.length, 4); assert.equal(saved.transport.length, 2)
      assert.equal(saved.materials[0].rate, '6000'); assert.equal(saved.transport[0].rate, '3000')
      await page.reload(); assert.equal(await page.locator('[data-sample-cost]').count(), 11)
      await page.locator('.cost-section-toggle').first().click()
      const material = page.locator('[data-sample-cost]').filter({ has: page.locator('select') })
      for (let i = 0; i < 4; i++) { const item = material.nth(i); await item.locator('input').nth(1).fill('2'); await item.locator('input').nth(2).fill('100'); await item.locator('select').selectOption('contractor') }
      assert.match((await page.locator('.cost-section-toggle').first().innerText()).replace(/[\u00a0\u202f]/g, ' '), /800,00 Kč/)
      await material.first().locator('select').selectOption('client')
      assert.match((await page.locator('.cost-section-toggle').first().innerText()).replace(/[\u00a0\u202f]/g, ' '), /600,00 Kč/)
      assert.doesNotMatch((await page.locator('.cost-section-toggle').first().innerText()).replace(/[\u00a0\u202f]/g, ' '), /800,00 Kč/)
      assert.match(await page.locator('.estimate-tax-summary output').innerText(), /162[\s\u00a0\u202f]?105/)
      await page.screenshot({ path: `/tmp/renovation_ux06_compat_${lang}_${width}.png`, fullPage: true })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
