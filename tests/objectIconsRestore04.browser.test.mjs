import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('stage icons preserve labels, controls, and responsive layout', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 768, 390]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(5000)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
      if (lang === 'cz') await page.getByRole('button', { name: 'CZ', exact: true }).click()
      const rail = page.locator('.object-stage-rail'), stages = rail.locator('button'); await rail.waitFor()
      await rail.screenshot({ path: `/tmp/renovation-icons04-${process.env.ICONS_PHASE || 'after'}-${lang}-${width}.png` })
      assert.equal(await stages.count(), 4); assert.equal(await stages.locator('svg.stage-icon').count(), 4)
      assert.deepEqual(await stages.locator('svg.stage-icon').evaluateAll(es => es.map(e => e.dataset.icon)), ['estimate', 'send', 'start', 'invoice'])
      assert.deepEqual(await stages.locator('span').allTextContents(), ['1', '2', '3', '4'])
      assert.equal(await stages.locator('svg.stage-icon').evaluateAll(es => es.every(e => { const r = e.getBoundingClientRect(); return r.width === 20 && r.height === 20 && e.getAttribute('aria-hidden') === 'true' })), true)
      assert.equal(await stages.evaluateAll(es => es.every(e => { const a = e.querySelector('svg').getBoundingClientRect(), b = e.querySelector('strong').getBoundingClientRect(), r = e.getBoundingClientRect(); return a.right <= b.left + 1 && b.right <= r.right + 1 && e.scrollWidth <= e.clientWidth })), true)
      assert.equal(await stages.nth(1).isDisabled(), true); assert.equal(await stages.nth(2).isDisabled(), true)
      assert.equal(await page.locator('.ai-launcher').count(), 1); assert.equal(await page.locator('header .ai-launcher').count(), 0)
      await page.locator('.owner-preparation > summary').click(); const icons = page.locator('.wizard-help img'); assert.equal(await icons.count(), 7)
      assert.equal(await icons.evaluateAll(es => es.every(e => e.complete && e.naturalWidth > 0 && e.getBoundingClientRect().width === 30)), true)
      await stages.nth(3).click(); assert.match(page.url(), /tab=invoice/); await stages.nth(0).click(); assert.match(page.url(), /tab=estimate/)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
