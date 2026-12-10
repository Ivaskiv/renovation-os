import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('sidebar routes, languages, disabled controls and mobile drawer', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout01.html#projects`)
      await page.locator('.navigation button[aria-current=page]').filter({ hasText: "Об'єкти" }).waitFor({ state: 'attached' })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout01.html#overview`)
      const nav = page.locator('.navigation')
      const open = async () => { if (width === 390) await page.getByRole('button', { name: 'Відкрити меню' }).click() }
      await open()
      assert.equal(await nav.locator('button').count(), 8)
      assert.equal(await nav.locator('button:disabled').count(), 4)
      assert.equal(await nav.locator('[aria-current=page]').innerText(), 'Головна')
      await page.screenshot({ path: `/tmp/renovation-sidebar-01-${width}.png` })
      await nav.getByRole('button', { name: "Об'єкти" }).click()
      assert.equal(new URL(page.url()).hash, '#projects')
      await open()
      assert.equal(await nav.locator('[aria-current=page]').innerText(), "Об'єкти")
      await nav.getByRole('button', { name: 'Бригада і графік' }).click()
      assert.equal(new URL(page.url()).hash, '#shifts')
      await page.goBack()
      await page.waitForURL('**#projects')
      await open()
      assert.equal(await nav.locator('[aria-current=page]').innerText(), "Об'єкти")
      await page.goForward()
      await page.waitForURL('**#shifts')
      await nav.locator('button[aria-current=page]').filter({ hasText: 'Бригада і графік' }).waitFor({ state: 'attached' })
      await page.goBack()
      await page.waitForURL('**#projects')
      await nav.locator('button[aria-current=page]').filter({ hasText: "Об'єкти" }).waitFor({ state: 'attached' })
      await nav.getByRole('button', { name: 'Фінанси та виплати' }).click()
      assert.equal(new URL(page.url()).hash, '#finance')
      await open()
      assert.equal(await nav.locator('[aria-current=page]').innerText(), 'Фінанси та виплати')
      if (width === 390) { await page.keyboard.press('Escape'); assert.equal(await page.getByRole('button', { name: 'Відкрити меню' }).getAttribute('aria-expanded'), 'false') }
      await page.getByRole('button', { name: 'CZ', exact: true }).click()
      if (width === 390) await page.getByRole('button', { name: 'Otevřít nabídku' }).click()
      assert.equal(await nav.locator('button').nth(3).innerText(), 'Přejímky a protokoly')
      assert.ok(await nav.locator('button').nth(3).isDisabled())
      if (width === 390) await page.locator('.drawer-close').click()
      const geometry = await page.locator('.main').boundingBox()
      assert.ok(geometry.x >= (width === 1440 ? 190 : 0))
      assert.ok(geometry.x + geometry.width <= width + 1)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
