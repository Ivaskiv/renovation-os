import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('estimate groups start collapsed and preserve edits and state through save and reload', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } })
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?multiple&lang=${lang}`)
   const groups = page.locator('.estimate-group-heading'), toggles = groups.locator('.estimate-group-toggle')
   await toggles.first().waitFor(); assert.equal(await toggles.count(), 2)
   assert.deepEqual(await toggles.evaluateAll(es => es.map(e => e.getAttribute('aria-expanded'))), ['false', 'false'])
   assert.match(await groups.first().innerText(), /2/); assert.match(await groups.first().innerText(), /400/)
   for (const selector of ['.estimate-group-toggle span', '.estimate-group-count', '.estimate-group-header-total']) { const rect = await groups.first().locator(selector).boundingBox(); assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= width, `${selector} visible at ${width}px`) }
   const all = page.getByRole('button', { name: ua ? 'Розгорнути всі' : 'Rozbalit vše', exact: true })
   const none = page.getByRole('button', { name: ua ? 'Згорнути всі' : 'Sbalit vše', exact: true })
   await toggles.first().click(); const input = page.getByLabel(ua ? 'Кільк. 6' : 'Mn. 6'); await input.fill('3')
   await toggles.first().click(); assert.equal(await input.count(), 0); await toggles.first().click(); assert.equal(await input.inputValue(), '3')
   await all.click(); assert.deepEqual(await toggles.evaluateAll(es => es.map(e => e.getAttribute('aria-expanded'))), ['true','true'])
   await none.click(); assert.deepEqual(await toggles.evaluateAll(es => es.map(e => e.getAttribute('aria-expanded'))), ['false','false'])
   await page.getByRole('button', { name: ua ? 'ЗБЕРЕГТИ' : 'ULOŽIT', exact: true }).click()
   await page.getByText(ua ? 'ЗБЕРЕЖЕНО' : 'ULOŽENO', { exact: true }).first().waitFor()
   assert.deepEqual(await toggles.evaluateAll(es => es.map(e => e.getAttribute('aria-expanded'))), ['false','false'])
   await page.reload(); await toggles.first().waitFor(); assert.deepEqual(await toggles.evaluateAll(es => es.map(e => e.getAttribute('aria-expanded'))), ['false','false'])
   await toggles.first().click(); assert.equal(await input.inputValue(), '3')
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
   await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
