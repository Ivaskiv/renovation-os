import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('order creation continues to the saved estimate and reloads details', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const language of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/order01.html`)
      if (language === 'cz') await page.getByRole('button', { name: 'CZ', exact: true }).click()
      await page.getByRole('button', { name: language === 'ua' ? /НОВА STAVBA/ : /NOVÁ STAVBA/ }).first().click()
      await page.locator('[data-method=manual]').click()
      const form = page.locator('.project-create-form').first()
      await form.locator('input').nth(0).fill('House')
      await form.locator('input').nth(1).fill('Customer')
      await form.locator('button[type=submit]').dblclick()
      await page.locator('.estimate-sheet').waitFor()
      assert.match(page.url(), /project=.*tab=estimate/)
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('order01-projects')).length), 1)
      await page.reload()
      const details = page.locator('section.project-create-form')
      await details.waitFor()
      assert.equal(await details.locator('input').nth(0).inputValue(), 'House')
      assert.equal(await details.locator('input').nth(1).inputValue(), 'Customer')
      assert.equal(await details.locator('input').nth(0).getAttribute('readonly'), '')
      await page.locator('.estimate-sheet').waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
