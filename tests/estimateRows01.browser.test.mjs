import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('add work stays in its historical group across save and reload', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const [width, lang] of [[1440, 'ua'], [390, 'ua'], [1440, 'cz'], [390, 'cz']]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?multiple&lang=${lang}`)
      const groups = page.locator('.estimate-sheet > .estimate-sheet-scroll > table > tbody')
      await groups.first().waitFor()
      assert.equal(await groups.count(), 2)
      assert.deepEqual(await groups.locator('.estimate-category-cell input').evaluateAll(inputs => inputs.map(input => input.value)), ['Walls', 'Walls'])
      assert.deepEqual(await groups.locator('.estimate-row-number').allTextContents(), ['1', '2', '1'])
      assert.deepEqual(await groups.locator('.estimate-group-total td').allTextContents(), ['400,00 Kč', '200,00 Kč'])
      assert.equal(await groups.first().locator('.estimate-category-cell input').evaluate(el => { const style = getComputedStyle(el); return el.getBoundingClientRect().width > 100 && style.color !== style.backgroundColor && Number(style.fontWeight) >= 700 }), true)
      assert.ok(await groups.first().locator('.estimate-group-heading').evaluate(el => el.getBoundingClientRect().height) <= 40)
      assert.ok(await groups.first().locator('.estimate-group-add-row').evaluate(el => el.getBoundingClientRect().height) <= 36)
      assert.equal(await page.locator('.estimate-group-heading .estimate-group-add').count(), 0)
      assert.equal(await page.locator('.estimate-group-add').count(), 2)
      const first = groups.nth(0), other = groups.nth(1), add = first.locator('.estimate-group-add')
      assert.equal(await add.textContent(), '+')
      assert.equal(await add.getAttribute('title'), lang === 'ua' ? 'Додати роботу' : 'Přidat práci')
      assert.equal(await add.evaluate(el => Math.abs(el.getBoundingClientRect().right - el.closest('td').getBoundingClientRect().right) <= 6), true)
      await first.locator('.estimate-group-toggle').click(); assert.equal(await first.locator('.estimate-group-add').count(), 0)
      await first.locator('.estimate-group-toggle').click()
      await add.focus(); await page.keyboard.press('Enter')
      assert.equal(await first.locator('tr[data-work-id]').count(), 3)
      assert.deepEqual(await first.locator('.estimate-row-number').allTextContents(), ['1', '2', '3'])
      assert.equal(await first.locator('.estimate-group-total td').innerText(), '—')
      assert.equal(await first.locator('tr[data-work-id]').last().locator('td:first-child input').evaluate(el => document.activeElement === el), true)
      await add.click()
      assert.equal(await first.locator('tr[data-work-id]').count(), 4)
      assert.equal(await other.locator('tr[data-work-id]').count(), 1)
      await first.locator('tr[data-work-id]').nth(2).locator('td:first-child input').fill('Added one')
      await first.locator('tr[data-work-id]').nth(3).locator('td:first-child input').fill('Added two')
      await page.getByRole('button', { name: lang === 'ua' ? 'ЗБЕРЕГТИ' : 'ULOŽIT', exact: true }).click()
      const saved = await page.evaluate(() => window.saved.document.rows.work)
      assert.deepEqual(saved.map(row => row.description), ['First', 'Second', 'Added one', 'Added two', 'Walls', 'Other'])
      assert.deepEqual(saved.map(row => row.source?.groupKey ?? null), ['wall-key', 'wall-key', null, null, 'wall-key', 'other-key'])
      await page.reload(); await groups.first().waitFor()
      assert.equal(await groups.count(), 2)
      assert.deepEqual(await groups.first().locator('tr[data-work-id] td:first-child input').evaluateAll(inputs => inputs.map(input => input.value)), ['First', 'Second', 'Added one', 'Added two'])
      assert.equal(await groups.nth(1).locator('tr[data-work-id] td:first-child input').inputValue(), 'Other')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.screenshot({ path: `/tmp/renovation-estimate-ui-01-${lang}-${width}.png`, fullPage: true })
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
