import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('catalog error is distinct from empty and retry recovers', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?failCatalogOnce`)
    await page.getByRole('button', { name: 'Обрати категорію 5' }).click()
    const menu = page.locator('.estimate-category-menu')
    await menu.getByRole('alert').waitFor()
    await menu.getByLabel('Пошук категорії').fill('missing')
    assert.equal(await menu.getByText('Категорій не знайдено.').count(), 0)
    await menu.getByRole('button', { name: 'ПОВТОРИТИ' }).click()
    await menu.getByText('Категорій не знайдено.').waitFor()
    assert.equal(await menu.getByRole('alert').count(), 0)
    await menu.getByLabel('Пошук категорії').fill('Shared')
    assert.equal(await menu.getByRole('button', { name: 'Shared', exact: true }).count(), 1)
  } finally { await browser?.close(); await server.close() }
})

test('category dropdown creates, selects, reuses and handles cancellation and failure', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const [width, lang] of [[1440, 'ua'], [390, 'ua'], [1440, 'cz'], [390, 'cz']]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      const base = `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html`
      await page.goto(`${base}?lang=${lang}`)
      const ua = lang === 'ua', label = ua ? 'Категорія 5' : 'Kategorie 5'
      const trigger = page.getByRole('button', { name: ua ? 'Обрати категорію 5' : 'Vybrat kategorii 5' })
      await page.getByLabel(label).waitFor(); await trigger.click()
      const menu = page.locator('.estimate-category-menu')
      const box = await menu.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 900)
      assert.equal(await menu.getByRole('button', { name: 'Shared', exact: true }).count(), 1)
      const add = ua ? '+ ДОДАТИ ВЛАСНУ КАТЕГОРІЮ' : '+ PŘIDAT VLASTNÍ KATEGORII'
      const name = ua ? 'Назва категорії' : 'Název kategorie'
      const save = ua ? 'ЗБЕРЕГТИ КАТЕГОРІЮ' : 'ULOŽIT KATEGORII'
      await menu.getByRole('button', { name: add }).click(); await menu.getByLabel(name).fill('Cancelled'); await menu.getByRole('button', { name: ua ? 'СКАСУВАТИ' : 'ZRUŠIT' }).click()
      assert.equal(await page.getByLabel(label).inputValue(), 'Walls')
      await menu.getByRole('button', { name: add }).click(); await menu.getByLabel(name).fill('FAIL'); await menu.getByRole('button', { name: save }).click(); assert.equal(await menu.getByRole('alert').count(), 1)
      assert.equal(await page.getByLabel(label).inputValue(), 'Walls')
      await menu.getByLabel(name).fill('New category'); await menu.getByRole('button', { name: save }).click(); assert.equal(await page.getByLabel(label).inputValue(), 'New category')
      assert.match(await page.locator('.estimate-tax-summary output').innerText(), /400,00/)
      await page.getByRole('button', { name: ua ? 'ЗБЕРЕГТИ' : 'ULOŽIT', exact: true }).click()
      const saved = await page.evaluate(() => window.saved)
      assert.equal(saved.document.rows.work[0].category, 'New category'); assert.equal(saved.document.rows.work[0].source.groupKey, 'wall-key'); assert.equal(saved.document.rows.work[0].source.category, 'Walls'); assert.equal(saved.document.rows.work[0].rate, '100'); assert.equal(saved.document.rows.work[0].quantity, '2')
      await page.goto(`${base}?lang=${lang}&project=another`); await trigger.click(); assert.equal(await menu.getByRole('button', { name: 'New category', exact: true }).count(), 1)
      await menu.getByRole('button', { name: add }).click(); await menu.getByLabel(name).fill(' new CATEGORY '); await menu.getByRole('button', { name: save }).click()
      assert.equal(await page.getByLabel(label).inputValue(), 'New category')
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('categories')).length), 2)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})


test('a late catalog read does not erase a successful create', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?slowCatalog`)
    const trigger = page.getByRole('button', { name: 'Обрати категорію 5' })
    await trigger.click()
    const menu = page.locator('.estimate-category-menu')
    await menu.getByRole('button', { name: '+ ДОДАТИ ВЛАСНУ КАТЕГОРІЮ' }).click()
    await menu.getByLabel('Назва категорії').fill('Race category')
    await menu.getByRole('button', { name: 'ЗБЕРЕГТИ КАТЕГОРІЮ' }).click()
    await page.getByLabel('Категорія 5').fill('Walls')
    await page.waitForTimeout(1500)
    await trigger.click()
    assert.equal(await menu.getByRole('button', { name: 'Race category', exact: true }).count(), 1)
  } finally { await browser?.close(); await server.close() }
})
