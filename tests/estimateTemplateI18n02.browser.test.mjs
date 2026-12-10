import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('controlled example translates while owner edits and stored units remain intact', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&switchLocale&lang=${lang}&project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5`)
      await page.getByRole('button', { name: lang === 'ua' ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR' }).click()
      const rows = page.locator('tr[data-work-id]')
      const categories = page.locator('.estimate-group-heading input')
      const names = () => rows.locator('td:first-child input').evaluateAll(inputs => inputs.map(input => input.value))
      const groups = () => categories.evaluateAll(inputs => inputs.map(input => input.value))
      const expectedCz = ['Odstranění staré dlažby', 'Příprava stěn', 'Odvoz stavebního odpadu', 'Penetrace povrchů', 'Montáž elektroinstalačních bodů', 'Pokládka kabelů', 'Vodovodní přípojné body', 'Montáž sanitárních zařízení', 'Omítání stěn', 'Malování stěn a stropů', 'Pokládka podlahové krytiny', 'Úklid stavby po rekonstrukci']
      if (lang === 'ua') await page.getByRole('button', { name: 'Switch language' }).click()
      assert.deepEqual(await names(), expectedCz)
      assert.deepEqual(await groups(), ['Demontáž a příprava', 'Elektroinstalace a instalatérské práce', 'Dokončovací práce'])
      assert.equal(await rows.nth(0).locator('td').nth(3).locator('input').inputValue(), 'm²')
      assert.equal(await rows.nth(2).locator('td').nth(3).locator('input').inputValue(), 'jízdy')
      await rows.first().locator('td:first-child input').fill('Vlastní text')
      await page.getByRole('button', { name: 'Switch language' }).click()
      assert.equal((await names())[0], 'Vlastní text')
      assert.equal((await names())[1], 'Підготовка стін')
      assert.equal((await names())[11], 'Прибирання після ремонту')
      assert.equal(await rows.nth(0).locator('td').nth(3).locator('input').inputValue(), 'м²')
      await page.locator('.estimate-disclosure-header .save-state').click()
      await page.waitForFunction(() => window.saved?.revision === 3)
      const saved = await page.evaluate(() => window.saved.document.rows.work)
      assert.equal(saved[0].description, 'Vlastní text'); assert.equal(saved[0].unit, 'm2'); assert.equal(saved[2].unit, 'trips')
      assert.equal(saved.at(-1).description, 'uklid stavby')
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
