import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('brief editor saves a complete revisioned snapshot, reloads and preserves conflicts', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/order02b2.html?lang=${lang}`)
      const address = page.getByLabel(lang === 'ua' ? 'Адреса об’єкта' : 'Adresa stavby')
      const description = page.getByLabel(lang === 'ua' ? 'Опис робіт' : 'Popis prací')
      await address.fill('Example address'); await description.fill('Example work')
      await page.locator('button[type=submit]').click()
      await page.locator('.save-state--saved').waitFor()
      const calls = await page.evaluate(() => JSON.parse(localStorage.getItem('calls')))
      assert.equal(calls.length, 1); assert.equal(calls[0].name, 'save_project_brief'); assert.equal(calls[0].params.p_expected_revision, 0)
      assert.equal(Object.keys(calls[0].params.p_brief).length, 11)
      assert.deepEqual(calls[0].params.p_brief.measurements, { area: 25 }); assert.equal(calls[0].params.p_brief.customer_budget, 123.45); assert.equal(calls[0].params.p_brief.customer_contact, 'Contact'); assert.equal(calls[0].params.p_brief.requested_end_date, '2027-02-01')
      await page.reload(); assert.equal(await address.inputValue(), 'Example address'); assert.equal(await description.inputValue(), 'Example work')
      await page.evaluate(() => localStorage.setItem('mode', 'failure'))
      await address.fill('Unsaved failure'); await page.locator('button[type=submit]').click(); await page.getByRole('alert').waitFor()
      assert.equal(await page.getByRole('status').count(), 0); assert.equal(await address.inputValue(), 'Unsaved failure')
      await page.evaluate(() => localStorage.setItem('mode', 'conflict'))
      await page.locator('button[type=submit]').click(); await page.getByRole('alert').waitFor()
      assert.equal(await address.inputValue(), 'Unsaved failure'); assert.equal(await page.locator('button[type=submit]').isDisabled(), true)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
