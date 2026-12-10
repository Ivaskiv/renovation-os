import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('estimate dialogs dismiss only on genuine backdrop clicks', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=ua`)
      await page.getByText('Перевірка та аналіз', { exact: true }).click()
      const open = page.getByRole('button', { name: 'Що таке маржа?' })
      const dialog = page.locator('dialog')
      await open.click()
      await dialog.locator('h2').click()
      assert.equal(await dialog.count(), 1, 'content click')
      const box = await dialog.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + 20); await page.mouse.down(); await page.mouse.move(1, 1); await page.mouse.up()
      assert.equal(await dialog.count(), 1, 'drag from content')
      await page.mouse.click(1, 1)
      assert.equal(await dialog.count(), 0, 'backdrop click')
      await open.click(); await dialog.getByRole('button', { name: 'Закрити' }).click(); assert.equal(await dialog.count(), 0, 'X')
      await open.click(); await page.keyboard.press('Escape'); assert.equal(await dialog.count(), 0, 'Escape')
      const forecast = page.getByRole('button', { name: 'РЕДАГУВАТИ ВИТРАТИ' })
      await forecast.click(); const originalForecastValue = await dialog.locator('input').first().inputValue(); await dialog.locator('input').first().fill('123'); await page.mouse.click(1, 1)
      assert.equal(await dialog.count(), 0)
      await forecast.click(); assert.equal(await dialog.locator('input').first().inputValue(), originalForecastValue); await dialog.getByRole('button', { name: 'Закрити' }).click()
      await forecast.click(); await dialog.locator('input').first().fill('456'); await dialog.getByRole('button', { name: 'Закрити' }).click()
      await forecast.click(); assert.equal(await dialog.locator('input').first().inputValue(), originalForecastValue, 'X cancels edits like backdrop'); await dialog.getByRole('button', { name: 'Закрити' }).click()
      await page.locator('tr[data-work-id]').first().locator('.estimate-row-edit').click()
      await dialog.getByRole('button', { name: 'РЕДАГУВАТИ РОБОТУ' }).click()
      await dialog.getByLabel('КАТАЛОГ').click(); await dialog.getByLabel('Пошук роботи в каталозі').fill('test')
      assert.equal(await dialog.count(), 1, 'nested catalog interaction')
      await dialog.getByRole('button', { name: 'Закрити' }).click()
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})

test('assistant and project confirmation use their existing backdrop close paths', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#overview`)
      const launcher = page.locator('.ai-launcher'); await launcher.click(); await page.mouse.click(1, 1)
      assert.equal(await page.locator('.ai-panel').count(), 0, 'assistant backdrop')
      assert.equal(await launcher.evaluate(el => el === document.activeElement), true, 'assistant focus restored')
      await page.getByRole('button', { name: 'Видалити STAVBA' }).first().click()
      await page.mouse.click(1, 1)
      assert.equal(await page.locator('dialog.delete-dialog').count(), 0, 'confirmation backdrop')
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})

test('pending project deletion blocks both X and backdrop', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/modal-backdrop06.html`)
      await page.getByRole('button', { name: 'Видалити STAVBA' }).click()
      const dialog = page.locator('dialog.delete-dialog')
      await dialog.getByRole('button', { name: 'ВИДАЛИТИ', exact: true }).click()
      assert.equal(await dialog.getByRole('button', { name: 'Закрити' }).isDisabled(), true)
      await page.mouse.click(1, 1); assert.equal(await dialog.count(), 1)
      await page.keyboard.press('Escape'); assert.equal(await dialog.count(), 1)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
