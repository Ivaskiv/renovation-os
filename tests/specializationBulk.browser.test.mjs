import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('selection, confirmation, loading, error and refreshed counters', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Set RENOVATION_PLAYWRIGHT and RENOVATION_CHROME' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    const port = server.httpServer.address().port
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.setDefaultTimeout(7000)
    await page.goto(`http://127.0.0.1:${port}/tests/fixtures/specializationBulk.html`)
    await page.getByText('Зачекайте…').waitFor()
    await page.getByText('Усього: 21 · На перевірці: 20 · Затверджено: 1').waitFor()
    assert.equal(await page.locator('details').evaluate(el => el.open), false)
    await page.getByRole('button', { name: 'Обрати всі чернетки' }).click()
    await page.getByRole('button', { name: 'ЗАТВЕРДИТИ ВСІ (20)' }).click()
    await page.getByText('Затвердити вибрані спеціалізації: 20?').waitFor()
    await page.getByRole('button', { name: 'СКАСУВАТИ' }).click()
    assert.equal((await page.evaluate(() => window.testCalls)).length, 0)
    await page.getByRole('button', { name: 'Зняти вибір' }).click()
    await page.locator('summary').click()
    await page.getByLabel('Пошук').fill('UA 2')
    await page.getByLabel('Статус').selectOption('draft')
    await page.getByRole('checkbox', { name: /UA 2 · CZ 2/ }).check()
    await page.getByRole('button', { name: 'ЗАТВЕРДИТИ ВСІ (1)' }).click()
    await page.getByText('Затвердити вибрані спеціалізації: 1?').waitFor()
    await page.getByRole('button', { name: 'ПІДТВЕРДИТИ' }).click()
    await page.getByText('Зачекайте…').waitFor()
    await page.getByRole('alert').waitFor()
    await page.getByRole('button', { name: 'Спробувати ще раз' }).click()
    await page.getByRole('button', { name: 'ЗАТВЕРДИТИ ВСІ (1)' }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: 'ЗАТВЕРДИТИ ВСІ (1)' }).click()
    await page.getByRole('button', { name: 'ПІДТВЕРДИТИ' }).click()
    await page.getByText('Затверджено: 1', { exact: true }).waitFor()
    await page.getByText('Усього: 21 · На перевірці: 19 · Затверджено: 2').waitFor()
    assert.deepEqual(await page.evaluate(() => window.testCalls), [['work_2'], ['work_2']])
    assert.equal(await page.getByRole('button', { name: 'ЗАТВЕРДИТИ ВСІ (0)' }).isDisabled(), true)
    await page.goto(`http://127.0.0.1:${port}/tests/fixtures/specializationBulk.html?many=1`)
    await page.getByText('Усього: 1001 · На перевірці: 1000 · Затверджено: 1').waitFor()
    await page.getByRole('button', { name: 'Обрати всі чернетки' }).click()
    await page.getByRole('button', { name: 'ЗАТВЕРДИТИ ВСІ (1000)' }).click()
    await page.getByText('Затвердити вибрані спеціалізації: 1000?').waitFor()
    assert.ok(await page.getByRole('button').count() < 10)
  } finally { await browser?.close(); await server.close() }
})
