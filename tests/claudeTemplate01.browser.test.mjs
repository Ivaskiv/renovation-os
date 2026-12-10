import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('object template positions checks and the shared assistant responsively', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try {
  await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440,390]) for (const lang of ['ua','cz']) {
   const page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(8000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   await page.locator('.object-stage-rail').waitFor(); if (lang === 'cz') await page.getByRole('button',{name:'CZ',exact:true}).click()
   const checks = page.locator('.project-workspace-checks'), main = page.locator('.project-workspace-main')
   assert.equal(await checks.locator('.wizard-help').count(),7)
   assert.equal(await checks.locator('details').evaluate(el=>el.open), width > 999)
   const [cb, mb] = await Promise.all([checks.boundingBox(), main.boundingBox()]); if (width > 999) assert.ok(cb.x >= mb.x + mb.width - 1); else assert.ok(cb.y + cb.height <= mb.y + 1)
   if (width < 1000) await checks.locator('summary').click()
   await checks.locator('.wizard-help').first().click(); const panel = page.getByRole('dialog',{name:'RENOVATION AI'}); await panel.waitFor()
   const box = await panel.boundingBox(); assert.ok(box.x >= 0 && Math.abs(box.x + box.width - width) < 2 && box.y === 0 && box.height === 900)
   assert.match(await panel.innerText(), lang === 'ua' ? /Крок 1 \/ 7/ : /Krok 1 \/ 7/)
   await page.keyboard.press('Escape'); assert.equal(await panel.count(),0)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true)
   await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
