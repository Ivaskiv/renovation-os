import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

const project = '26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5'
test('test estimate action appends once to the existing draft and saves through the owner', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const lang of ['ua', 'cz']) for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      const url = `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&lang=${lang}&project=`
      await page.goto(url + 'another-project')
      await page.locator('.estimate-group-toggle').first().click(); await page.locator('tr[data-work-id]').first().waitFor()
      assert.equal(await page.getByRole('button', { name: /ЗАПОВНИТИ ПРИКЛАД|VYPLNIT VZOR/ }).count(), 0)
      await page.goto(url + project)
      await page.locator('.estimate-group-toggle').first().click()
      const rows = page.locator('tr[data-work-id]')
      await rows.first().waitFor()
      assert.equal(await rows.first().locator('input').first().inputValue(), 'uklid stavby')
      await rows.first().locator('input').first().fill('uklid stavby upraveno')
      const before = await rows.first().locator('input').evaluateAll(inputs => inputs.map(input => input.value))
      const action = page.getByRole('button', { name: lang === 'ua' ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR' })
      assert.equal(await action.isVisible(), true)
      const box = await action.boundingBox()
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1)
      await action.click()
      await page.getByRole('button', { name: lang === 'ua' ? 'Розгорнути всі' : 'Rozbalit vše' }).click()
      assert.equal(await rows.count(), 12)
      assert.equal(await page.locator('.estimate-work-cell small').count(), 0)
      assert.match(await page.locator('.calculator').textContent(), lang === 'ua' ? /Орієнтовні обсяги та ціни/ : /Orientační množství a ceny/)
      assert.deepEqual(await rows.last().locator('input').evaluateAll(inputs => inputs.map(input => input.value)), before)
      assert.match(await page.locator('.estimate-tax-summary output').textContent(), /162[\s\u00a0\u202f]?105/)
      assert.match(await page.locator('.estimate-owner-summary').textContent(), /187[\s\u00a0\u202f]?895/)
      const groups = page.locator('.estimate-sheet > .estimate-sheet-scroll > table > tbody')
      assert.equal(await groups.count(), 3)
      for (const [i, total] of ['34 700', '43 075', '84 330'].entries()) { assert.equal(await groups.nth(i).locator('tr[data-work-id]').count(), 4); assert.equal((await groups.nth(i).locator('.estimate-group-total').textContent()).replace(/[\u00a0\u202f]/g, ' ').includes(total), true) }
      const rate = rows.first().locator('input').nth(1); await rate.fill('400'); assert.match(await page.locator('.estimate-tax-summary output').textContent(), /163[\s\u00a0\u202f]?105/); await rate.fill('350')
      for (const category of (lang === 'ua' ? ['Демонтаж і підготовка', 'Електрика і сантехніка', 'Оздоблення і завершення'] : ['Demontáž a příprava', 'Elektroinstalace a instalatérské práce', 'Dokončovací práce'])) assert.ok(await page.locator('.estimate-group-heading input').evaluateAll((inputs, category) => inputs.some(input => input.value === category), category), category)
      assert.equal(await page.evaluate(() => window.saved), undefined)
      assert.match(await page.locator('.calculator > .estimate-disclosure-header').textContent(), lang === 'ua' ? /незбережені зміни/ : /neuložené změny/)
      await action.click()
      assert.equal(await rows.count(), 12)
      await page.locator('.estimate-disclosure-header .save-state').click()
      await page.waitForFunction(() => window.saved?.revision === 3)
      const saved = await page.evaluate((id) => JSON.parse(sessionStorage.getItem(`estimateGroupsSaved:${id}`)), project)
      assert.equal(saved.document.rows.work.length, 12)
      assert.deepEqual(saved.document.rows.work.at(-1), { id: 1, stableId: 'row:1da2ee84-42e0-4105-ba7c-efc9b99c1a6f', description: 'uklid stavby upraveno', quantity: '44', unit: 'hod.', rate: '300', purchaser: '', category: 'Úklid', kind: 'item' })
      await page.reload()
      await page.getByRole('button', { name: lang === 'ua' ? 'Розгорнути всі' : 'Rozbalit vše' }).click()
      await rows.first().waitFor()
      assert.equal(await rows.count(), 12)
      assert.equal(await groups.count(), 3)
      assert.match(await page.locator('.estimate-tax-summary output').textContent(), /162[\s\u00a0\u202f]?105/)
      await action.click()
      assert.equal(await rows.count(), 12)
      assert.equal(await page.locator('.estimate-disclosure-header .save-state--saved').count(), 1)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
