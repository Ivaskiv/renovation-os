import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('object workspace keeps only the compact save bar sticky across views and sizes', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440, 768, 390, 320]) for (const lang of ['ua', 'cz']) {
   const page = await browser.newPage({ viewport: { width, height: 700 } }); page.setDefaultTimeout(8000); const ua = lang === 'ua'
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-save-ux09.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   const rail = page.locator('.object-stage-rail'); await rail.waitFor(); if (!ua) await page.getByRole('button', { name: 'CZ', exact: true }).click()
   const bar = page.locator('.workspace-sticky-bar'), header = page.locator('.fanda-project-header'), save = bar.locator('.save-state'); await bar.waitFor(); await save.waitFor()
   assert.equal(await bar.locator('.object-stage-rail,.object-next-action,.owner-preparation').count(), 0)
   assert.equal(await page.locator('.calculator .save-state').count(), 0); assert.equal(await bar.locator('.save-state').count(), 1)
   const baseline = await header.boundingBox(); await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(100)
   const stuck = await bar.boundingBox(), scrolled = await header.boundingBox(); assert.ok(stuck.height <= 56); assert.ok(Math.abs(stuck.y) < 2); assert.ok(scrolled.y < baseline.y - 100)
   assert.equal(await bar.getByText('Object', { exact: true }).count(), 1); assert.match(await bar.innerText(), ua ? /Кошторис/ : /Rozpočet/)
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
   await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('.estimate-work-list').scrollIntoView({block:'start'}) }); const targetTop = (await page.locator('.estimate-work-list').boundingBox()).y; assert.ok(targetTop >= (await bar.boundingBox()).height - 2)
   await page.getByRole('button', { name: ua ? 'Розгорнути всі' : 'Rozbalit vše' }).click()
   const input = page.locator('.estimate-sheet tr[data-work-id] input').nth(1); await input.fill('123'); assert.equal(await bar.locator('.save-state--dirty').count(), 1); await bar.locator('.save-state--dirty').click(); await bar.locator('.save-state--saved').waitFor()
   await input.fill('124'); await page.evaluate(() => sessionStorage.setItem('mode', 'error')); await bar.locator('.save-state--dirty').click(); const retry = bar.locator('.save-state--error'); await retry.waitFor(); const retryBounds = await retry.boundingBox(); assert.ok(retryBounds.x >= 0 && retryBounds.x + retryBounds.width <= width); await page.evaluate(() => sessionStorage.removeItem('mode')); await retry.click(); await bar.locator('.save-state--saved').waitFor()
   await rail.getByRole('button', { name: ua ? 'Фактури та оплати' : 'Faktury a platby' }).click(); assert.match(page.url(), /tab=invoice/); assert.match(await bar.innerText(), ua ? /Фактура клієнту/ : /Faktura zákazníkovi/)
   for (const [view, label] of (ua ? [['overview','Зведення']] : [['overview','Přehled']])) {
    await page.locator('.object-view-links').getByRole('button', { name: label, exact: true }).click(); assert.match(page.url(), new RegExp(`tab=${view}`)); assert.match(await bar.innerText(), new RegExp(label)); assert.ok((await bar.boundingBox()).height <= 56); assert.equal(await bar.locator('.save-state').isVisible(), true)
   }
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
