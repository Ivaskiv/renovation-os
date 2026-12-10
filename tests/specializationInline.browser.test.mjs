import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('inline creation validates, reports duplicate and failure, and preserves the worker while a persisted draft awaits approval', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/workersDemo.html`)
      await page.getByRole('button', { name: /ДОДАТИ ПРАЦІВНИКА/ }).click()
      const modal = page.locator('dialog')
      await modal.getByLabel('ОСНОВНА СПЕЦІАЛІЗАЦІЯ').selectOption('zednik')
      assert.equal(await modal.locator('option[value="pending"]').count(), 0)
      await page.getByPlaceholder('Ім’я', { exact: true }).fill('Незмінене ім’я')
      await page.getByRole('button', { name: '+ ДОДАТИ НОВУ' }).focus(); await page.keyboard.press('Enter')
      const save = page.getByRole('button', { name: 'ЗБЕРЕГТИ СПЕЦІАЛІЗАЦІЮ' })
      await save.click(); assert.match(await page.locator('[role=alert]').innerText(), /обидві назви/)
      await page.getByLabel('Назва українською').fill('Дублікат'); await page.getByLabel('Назва чеською').fill('Test')
      await save.click(); assert.match(await page.locator('[role=alert]').innerText(), /вже є/)
      await page.getByLabel('Назва українською').fill('Помилка'); await save.click()
      assert.match(await page.locator('[role=alert]').innerText(), /Не вдалося зберегти/)
      assert.equal(await page.getByLabel('Назва українською').inputValue(), 'Помилка')
      await page.getByLabel('Назва українською').fill('Нова'); await save.click()
      assert.match(await modal.getByRole('status').innerText(), /Нова · На перевірці/)
      assert.equal(await modal.locator('option[value="custom_test"]').count(), 0)
      assert.equal(await page.getByPlaceholder('Ім’я', { exact: true }).inputValue(), 'Незмінене ім’я')
      assert.equal(await modal.getByLabel('ОСНОВНА СПЕЦІАЛІЗАЦІЯ').inputValue(), 'zednik')
      assert.ok(await modal.evaluate(el => el.getBoundingClientRect().width <= innerWidth))
      await page.close()
    }
    const cz = await browser.newPage()
    await cz.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/workersDemo.html?lang=cz`)
    await cz.getByRole('button', { name: /ДОДАТИ ПРАЦІВНИКА/ }).click()
    await cz.getByRole('button', { name: '+ PŘIDAT NOVOU' }).click()
    assert.equal(await cz.getByLabel('Ukrajinský název').count(), 1)
    assert.equal(await cz.getByLabel('Český název').count(), 1)
    await cz.close()
  } finally { await browser?.close(); await server.close() }
})
