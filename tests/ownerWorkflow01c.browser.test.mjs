import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('compact project menu reuses routes and preserves estimate drafts', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const language of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
      await page.locator('.estimate-sheet').waitFor()
      if (language === 'cz') await page.getByRole('button', { name: 'CZ', exact: true }).click()
      const nav = page.locator('.workspace-navigation')
      assert.equal(await nav.locator('.owner-stages, .workspace-project-tabs').count(), 0)
      await nav.locator('summary').click()
      assert.equal(await nav.getByRole('button').count(), 3)
      assert.equal(await page.locator('.object-stage-rail [aria-current=page]').count(), 1)
      assert.equal(await page.locator('.estimate-sheet').locator(':scope > .estimate-sheet-scroll > table > thead > tr > th').count(), 6)
      assert.equal(await page.locator('.fanda-wizard').isVisible(), false)
      await page.getByRole('button', { name: language === 'ua' ? '+ КАТЕГОРІЯ' : '+ KATEGORIE' }).click()
      await page.getByRole('dialog').getByLabel(language === 'ua' ? 'Назва' : 'Název').fill('Owner section')
      await page.getByRole('dialog').getByRole('button', { name: language === 'ua' ? 'ЗАСТОСУВАТИ' : 'POUŽÍT' }).click()
      await page.getByRole('button', { name: language === 'ua' ? 'Додати роботу' : 'Přidat práci' }).click()
      const input = page.locator('.estimate-sheet tr[data-work-id] td:first-child input').first()
      await input.fill('Owner draft')
      assert.match(await page.locator('.calculator-heading [role=status]').first().innerText(), language === 'ua' ? /незбережені/i : /neuložené/i)
      await page.locator('.object-stage-rail').getByRole('button', { name: language === 'ua' ? 'Фактури та оплати' : 'Faktury a platby' }).click()
      assert.match(page.url(), /tab=invoice/)
      assert.equal(await page.locator('.invoice-view').isVisible(), true)
      await page.locator('.object-stage-rail').getByRole('button', { name: language === 'ua' ? 'Кошторис' : 'Rozpočet' }).click()
      assert.match(page.url(), /tab=estimate/)
      assert.equal(await input.inputValue(), 'Owner draft')
      await page.locator('details.owner-preparation > summary').click()
      assert.equal(await page.locator('.fanda-wizard li').count(), 7)
      assert.equal(await page.locator('.fanda-wizard .wizard-help').count(), 7)
      assert.equal(await page.locator('.ai-launcher img').count(), 1)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.locator('details.owner-preparation > summary').click()
      await page.screenshot({ path: `/tmp/renovation-01c-${language}-${width}.png`, fullPage: true })
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
