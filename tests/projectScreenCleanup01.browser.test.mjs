import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('estimate opens with one stage rail and accessible readiness without hiding save errors', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try {
  await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440,390]) for (const lang of ['ua','cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(8000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-save-ux09.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   const rail = page.locator('.object-stage-rail'); await rail.waitFor(); if (!ua) await page.getByRole('button',{name:'CZ',exact:true}).click()
   assert.equal(await rail.count(),1); assert.equal(await rail.locator('button:disabled').count(),2)
   assert.equal(await page.locator('.brief-editor .brief-toggle').getAttribute('aria-expanded'),'false')
   assert.equal(await page.locator('.calculator > .estimate-disclosure-header .brief-toggle').getAttribute('aria-expanded'),'true')
   assert.equal(await page.locator('.estimate-sheet').isVisible(),true)
   assert.equal(await page.locator('.estimate-owner-summary .brief-toggle').getAttribute('aria-expanded'),'true')
   const checks = page.locator('.owner-preparation'); assert.equal(await checks.evaluate(el=>el.open),false); assert.equal(await checks.locator('.object-next-action').count(),1); assert.equal(await page.locator('.object-next-action').count(),1)
   if (!(await checks.evaluate(el=>el.open))) await checks.locator('summary').click()
   assert.equal(await checks.locator('.wizard-help').count(),7)
   await page.locator('.estimate-group-toggle').first().click(); const input = page.locator('.estimate-sheet tr[data-work-id] input').nth(1); await input.fill('123')
   await page.locator('.calculator > .estimate-disclosure-header .brief-toggle').click()
   await page.evaluate(()=>sessionStorage.setItem('mode','error')); await page.locator('.workspace-sticky-bar .save-state--dirty').click()
   const error = page.locator('.calculator > [role=alert]'); await error.waitFor(); assert.equal(await error.isVisible(),true)
   await rail.getByRole('button',{name:ua?'Фактури та оплати':'Faktury a platby'}).click(); const dialog = page.getByRole('dialog'); await dialog.waitFor(); await dialog.getByRole('button',{name:ua?'Залишитися':'Zůstat'}).click()
   await page.locator('.calculator > .estimate-disclosure-header .brief-toggle').click(); assert.equal(await input.inputValue(),'123')
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true)
   await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
