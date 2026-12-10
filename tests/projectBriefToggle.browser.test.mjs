import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('project brief stays mounted and accessible when toggled', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const ua = lang === 'ua'
      const page = await browser.newPage({ viewport: { width, height: 700 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/order02b3.html?lang=${lang}`)
      const title = page.getByRole('heading', { name: ua ? 'ВІДОМОСТІ ПРО ОБ’ЄКТ' : 'ÚDAJE O STAVBĚ' })
      const toggle = page.locator('.brief-toggle')
      const input = page.getByLabel(ua ? 'Контакт клієнта' : 'Kontakt na zákazníka')
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
      assert.equal(await title.isVisible(), true)
      await toggle.click()
      await input.fill('Unsaved value')
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
      const body = page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`)
      assert.equal(await body.count(), 1)
      await toggle.focus(); await page.keyboard.press('Enter')
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
      assert.equal(await title.isVisible(), true)
      assert.equal(await input.isVisible(), false)
      assert.equal(await input.count(), 1)
      assert.equal(await page.evaluate(() => localStorage.getItem('calls')), null)
      await page.keyboard.press('Space')
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
      assert.equal(await input.isVisible(), true)
      assert.equal(await input.inputValue(), 'Unsaved value')
      await toggle.click()
      await page.locator('.brief-header .save-state--dirty').click()
      await page.locator('.brief-header .save-state--saved').waitFor()
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
      await toggle.click()
      assert.equal(await input.inputValue(), 'Unsaved value')
      await input.fill('Another draft')
      await toggle.click()
      await page.evaluate(() => localStorage.setItem('mode', 'failure'))
      await page.locator('.brief-header .save-state--dirty').click()
      const alert = page.locator('.brief-editor > [role=alert]')
      await alert.waitFor()
      assert.equal(await alert.isVisible(), true)
      await toggle.click()
      assert.equal(await input.inputValue(), 'Another draft')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
