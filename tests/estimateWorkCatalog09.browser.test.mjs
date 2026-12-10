import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'
test('work catalog selection, creation, save and cross-project reuse in UA/CZ at desktop and mobile widths', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const base = `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html`
    for (const [width, lang] of [[1440,'ua'],[390,'ua'],[1440,'cz'],[390,'cz']]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } }); await page.goto(`${base}?lang=${lang}`)
      const ua = lang === 'ua', trigger = page.getByLabel(ua ? 'КАТАЛОГ' : 'KATALOG').first()
      await page.getByLabel(ua ? 'Вид роботи 5' : 'Druh práce 5').click(); let menu = page.locator('.work-dropdown-floating'); await menu.getByText('perlinka a štuk').waitFor()
      const search = menu.getByRole('searchbox'); await search.fill('perlinka'); assert.equal(await menu.locator('.work-dropdown-results button').count(), 1); await search.fill('')
      await menu.getByRole('button', { name: ua ? '+ ДОДАТИ ВЛАСНУ РОБОТУ' : '+ PŘIDAT VLASTNÍ PRÁCI' }).click(); await menu.getByLabel(ua ? 'Назва роботи' : 'Název práce').waitFor(); await menu.getByRole('button', { name: ua ? 'СКАСУВАТИ' : 'ZRUŠIT' }).click()
      const box = await menu.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 900)
      await menu.getByText('perlinka a štuk').click()
      await page.getByRole('button', { name: ua ? 'ЗБЕРЕГТИ' : 'ULOŽIT', exact: true }).click()
      let saved = await page.evaluate(() => window.saved); assert.equal(saved.document.rows.work[0].catalogItemId, '73fa64ec-e421-44df-9931-6d084edc83a6'); assert.equal(saved.document.rows.work[0].unit, 'm2'); assert.equal(saved.document.rows.work[0].source.category, 'Walls')
      await trigger.click(); await menu.getByRole('button', { name: ua ? '+ ДОДАТИ ВЛАСНУ РОБОТУ' : '+ PŘIDAT VLASTNÍ PRÁCI' }).click(); await menu.getByLabel(ua ? 'Назва роботи' : 'Název práce').fill('My work'); await menu.getByRole('button', { name: ua ? 'ЗБЕРЕГТИ РОБОТУ' : 'ULOŽIT PRÁCI' }).click()
      await page.getByRole('button', { name: ua ? 'ЗБЕРЕГТИ' : 'ULOŽIT', exact: true }).click(); saved = await page.evaluate(() => window.saved); const id = saved.document.rows.work[0].catalogItemId; assert.ok(id && id !== '73fa64ec-e421-44df-9931-6d084edc83a6')
      await page.reload(); assert.equal(await page.getByLabel(ua ? 'Вид роботи 5' : 'Druh práce 5').inputValue(), 'My work')
      await page.goto(`${base}?lang=${lang}&project=another`); await trigger.click(); menu = page.locator('.work-dropdown-floating'); await menu.getByText('My work').click(); await page.getByRole('button', { name: ua ? 'ЗБЕРЕГТИ' : 'ULOŽIT', exact: true }).click(); saved = await page.evaluate(() => window.saved); assert.equal(saved.document.rows.work[0].catalogItemId, id)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
test('a lost create response reuses the persistent key, and same-name entries stay distinct', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true }); const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html`)
    await page.evaluate(() => localStorage.setItem('failWorkOnce', 'yes'))
    const trigger = page.getByLabel('КАТАЛОГ').first(); await trigger.click(); let menu = page.locator('.work-dropdown-floating')
    await menu.getByRole('button', { name: '+ ДОДАТИ ВЛАСНУ РОБОТУ' }).click(); await menu.getByLabel('Назва роботи').fill('Same name'); await menu.getByRole('button', { name: 'ЗБЕРЕГТИ РОБОТУ' }).click(); await menu.getByRole('alert').waitFor()
    let items = await page.evaluate(() => JSON.parse(localStorage.getItem('workItems'))); const id = items.find(x => x.name === 'Same name').id
    await page.reload(); await trigger.click(); menu = page.locator('.work-dropdown-floating'); await menu.getByRole('button', { name: '+ ДОДАТИ ВЛАСНУ РОБОТУ' }).click(); await menu.getByLabel('Назва роботи').fill('Same name'); await menu.getByRole('button', { name: 'ЗБЕРЕГТИ РОБОТУ' }).click()
    items = await page.evaluate(() => JSON.parse(localStorage.getItem('workItems'))); assert.equal(items.filter(x => x.name === 'Same name').length, 1)
    await page.getByRole('button', { name: 'ЗБЕРЕГТИ', exact: true }).click(); assert.equal((await page.evaluate(() => window.saved)).document.rows.work[0].catalogItemId, id)
    await trigger.click(); await menu.getByRole('button', { name: '+ ДОДАТИ ВЛАСНУ РОБОТУ' }).click(); await menu.getByLabel('Назва роботи').fill('Same name'); assert.ok(await menu.getByText('Можливі збіги:').count()); await menu.getByRole('button', { name: 'ЗБЕРЕГТИ РОБОТУ' }).click()
    items = await page.evaluate(() => JSON.parse(localStorage.getItem('workItems'))); assert.equal(items.filter(x => x.name === 'Same name').length, 2); assert.notEqual(items.filter(x => x.name === 'Same name')[0].id, items.filter(x => x.name === 'Same name')[1].id)
  } finally { await browser?.close(); await server.close() }
})
