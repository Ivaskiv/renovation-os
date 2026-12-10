import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('worker modal, search, type and period controls operate in the actual component', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Set RENOVATION_PLAYWRIGHT and RENOVATION_CHROME' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/workersDemo.html`)
    assert.equal(await page.locator('.rw-person').count(), 5)
    for (const name of ['ДЕНЬ', 'ТИЖДЕНЬ', 'МІСЯЦЬ']) {
      const button = page.getByRole('button', { name, exact: true })
      await button.click()
      assert.equal(await button.getAttribute('aria-pressed'), 'true')
    }
    await page.getByRole('button', { name: 'ГРАФІК', exact: true }).click()
    await page.locator('.rw-plan-fields select').selectOption('kralupy2')
    await page.getByRole('button', { name: 'ПЕРЕГЛЯНУТИ ПЛАН' }).click()
    assert.match(await page.locator('.rw-plan-review').innerText(), /Нові: 20/)
    assert.match(await page.locator('.rw-plan-review').innerText(), /160/)
    await page.getByRole('button', { name: 'СТВОРИТИ ГРАФІК · ДЕМО' }).click()
    assert.equal(await page.locator('.rw-plan table tbody tr').count(), 22)
    await page.getByRole('button', { name: 'ПЕРЕГЛЯНУТИ ПЛАН' }).click()
    assert.match(await page.locator('.rw-plan-review').innerText(), /Повтори: 20/)
    await page.getByRole('button', { name: 'ТАБЕЛЬ', exact: true }).click()
    await page.getByLabel('Дата', { exact: true }).fill('2026-11-20')
    await page.getByRole('button', { name: 'ДЕНЬ', exact: true }).click()
    assert.match(await page.locator('.rw-approval').innerText(), /55 год/)
    await page.getByRole('button', { name: 'ВИПЛАТИ', exact: true }).click()
    assert.match(await page.locator('.rw-section').innerText(), /Підтверджених виплат.*немає/)
    await page.getByRole('button', { name: 'ПРАЦІВНИКИ', exact: true }).click()
    await page.getByLabel('Пошук працівників').fill('DIMA')
    assert.equal(await page.locator('.rw-person').count(), 1)
    await page.getByLabel('Пошук працівників').fill('')
    await page.getByRole('button', { name: 'БРИГАДНИКИ', exact: true }).click()
    assert.equal(await page.locator('.rw-person').count(), 3)
    await page.getByRole('button', { name: 'УСІ', exact: true }).click()
    await page.getByRole('button', { name: /ДОДАТИ ПРАЦІВНИКА/ }).click()
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('dialog').count(), 0)
    assert.equal(await page.locator('.rw-person').count(), 5)
    await page.getByRole('button', { name: /ДОДАТИ ПРАЦІВНИКА/ }).click()
    await page.locator('dialog select').first().selectOption('zednik')
    await page.getByPlaceholder('Ім’я', { exact: true }).fill('TEST WORKER')
    await page.getByRole('button', { name: 'ЗБЕРЕГТИ · ДЕМО' }).click()
    assert.equal(await page.locator('.rw-person').count(), 6)
    assert.equal(await page.locator('dialog').count(), 0)
  } finally { await browser?.close(); await server.close() }
})
