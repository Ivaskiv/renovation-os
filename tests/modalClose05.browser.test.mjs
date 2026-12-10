import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('modal close controls retain behavior and fit desktop and mobile in both languages', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=${lang}`)
      await page.getByText(lang === 'ua' ? 'Перевірка та аналіз' : 'Kontrola a analýza', { exact: true }).click()
      const help = page.getByRole('button', { name: lang === 'ua' ? 'Що таке маржа?' : 'Co je marže?' })
      await help.click()
      const dialog = page.getByRole('dialog')
      const close = dialog.getByRole('button', { name: lang === 'ua' ? 'Закрити' : 'Zavřít' })
      assert.equal(await dialog.locator('.modal-close').count(), 1)
      const dimensions = await close.evaluate(el => { const r = el.getBoundingClientRect(), d = el.closest('dialog').getBoundingClientRect(), s = getComputedStyle(el); return { width: r.width, height: r.height, right: r.right <= d.right, top: r.top >= d.top, radius: s.borderRadius, blur: s.backdropFilter } })
      assert.equal(dimensions.width, 44); assert.equal(dimensions.height, 44)
      assert.equal(dimensions.right && dimensions.top, true)
      assert.equal(dimensions.radius, '50%'); assert.match(dimensions.blur, /blur/)
      await close.focus(); await page.keyboard.press('Enter')
      assert.equal(await dialog.count(), 0)
      await help.click(); await page.keyboard.press('Escape'); assert.equal(await dialog.count(), 0)
      await page.getByRole('button', { name: lang === 'ua' ? 'РЕДАГУВАТИ ВИТРАТИ' : 'UPRAVIT NÁKLADY' }).click()
      const forecast = page.getByRole('dialog')
      const field = forecast.locator('input').first()
      const original = await field.inputValue()
      await field.fill('123')
      await forecast.getByRole('button', { name: lang === 'ua' ? 'Закрити' : 'Zavřít' }).click()
      await page.getByRole('button', { name: lang === 'ua' ? 'РЕДАГУВАТИ ВИТРАТИ' : 'UPRAVIT NÁKLADY' }).click()
      assert.equal(await page.getByRole('dialog').locator('input').first().inputValue(), original)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})

test('worker dialog close keeps click and backdrop handlers', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/workersDemo.html`)
    const open = page.getByRole('button', { name: /ДОДАТИ ПРАЦІВНИКА/ })
    await open.click()
    const close = page.getByRole('button', { name: 'Закрити форму' })
    const size = await close.evaluate(el => [el.getBoundingClientRect().width, el.getBoundingClientRect().height])
    assert.deepEqual(size, [44, 44]); await close.click(); assert.equal(await page.locator('dialog').count(), 0)
    await open.click(); await page.mouse.click(1, 1); assert.equal(await page.locator('dialog').count(), 0)
  } finally { await browser?.close(); await server.close() }
})
