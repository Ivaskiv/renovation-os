import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('owner workspace prioritizes preparation and avoids duplicate panels', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(4000)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=${lang}`)
      const header = page.locator('.fanda-project-header'), progress = header.locator('details.owner-preparation')
      await progress.waitFor(); assert.equal(await page.locator('details.owner-preparation').count(), 1); assert.equal(await progress.getAttribute('open'), null)
      assert.match(await progress.locator('summary').innerText(), ua ? /Перевірки · [0-7] із 7/ : /Kontroly · [0-7] ze 7/)
      await progress.locator('summary').click(); assert.equal(await progress.locator('ol li').count(), 7)
      assert.equal(await page.getByRole('button', { name: ua ? 'ПЕРЕВІРИТИ РЯДОК' : 'ZKONTROLOVAT ŘÁDEK' }).count(), 0)
      await progress.locator('summary').click()
      const review = page.locator('details.owner-review'); await review.locator('summary').first().click()
      assert.equal(await page.getByRole('heading', { name: ua ? 'Структура кошторису' : 'Struktura rozpočtu' }).count(), 0)
      assert.equal(await page.locator('.estimate-owner-summary').count(), 1)
      assert.equal(await page.locator('.estimate-cost-inputs [aria-expanded=true]').count(), 0)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.screenshot({path: `/tmp/renovation_ux07_${lang}_${width}.png`, fullPage:true}); await page.close()
    }
    const page = await browser.newPage(); await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html`)
    await page.locator('details.owner-review > summary').click()
    const simulator = page.locator('.estimate-price-margin')
    assert.equal(await simulator.getByText('Немає даних').count(), 0)
    assert.equal(await simulator.locator('.margin-options').isVisible(), true)
    await page.close()
  } finally { await browser?.close(); await server.close() }
})
