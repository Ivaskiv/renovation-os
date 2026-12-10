import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('remove selected work row, preserve groups, and save deletion', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const [width, lang] of [[1440, 'ua'], [390, 'ua'], [1440, 'cz'], [390, 'cz']]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(2000)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?multiple&lang=${lang}`)
      const groups = page.locator('.estimate-sheet > .estimate-sheet-scroll > table > tbody')
      await groups.first().waitFor()
      const label = lang === 'ua' ? 'Видалити рядок' : 'Odstranit řádek'
      const first = groups.first(), row = first.locator('tr[data-work-id]').first(), remove = row.getByRole('button', { name: new RegExp(label) })
      assert.equal(await remove.getAttribute('title'), label)
      assert.equal(await page.locator('tr[data-work-id] .estimate-row-remove[title]').count(), 3)
      let dialogs = 0
      page.on('dialog', async dialog => { dialogs++; await dialog.dismiss() })
      await remove.focus(); await page.keyboard.press('Enter')
      assert.equal(dialogs, 1); assert.equal(await first.locator('tr[data-work-id]').count(), 2)
      assert.equal(await page.locator('.estimate-disclosure-header .save-state--saved').count(), 1)
      page.removeAllListeners('dialog')
      page.on('dialog', async dialog => { dialogs++; await dialog.accept() })
      await remove.click()
      assert.equal(dialogs, 2)
      assert.deepEqual(await first.locator('tr[data-work-id] td:first-child input').evaluateAll(inputs => inputs.map(input => input.value)), ['Second'])
      assert.equal(await first.locator('.estimate-group-total td').innerText(), '200,00 Kč')
      assert.equal(await page.locator('.estimate-tax-summary output').innerText(), '400,00 Kč')
      assert.equal(await groups.nth(1).locator('tr[data-work-id] input').first().inputValue(), 'Other')
      await first.locator('.estimate-group-add').click()
      const empty = first.locator('tr[data-work-id]').last()
      await empty.getByRole('button', { name: new RegExp(label) }).click()
      assert.equal(dialogs, 2); assert.equal(await first.locator('tr[data-work-id]').count(), 1)
      await first.locator('.estimate-group-add').click()
      const filled = first.locator('tr[data-work-id]').last()
      await filled.locator('td:first-child input').fill('New work')
      page.removeAllListeners('dialog')
      page.on('dialog', async dialog => { dialogs++; await dialog.dismiss() })
      await filled.getByRole('button', { name: new RegExp(label) }).click()
      assert.equal(dialogs, 3); assert.equal(await filled.locator('td:first-child input').inputValue(), 'New work')
      page.removeAllListeners('dialog')
      page.on('dialog', async dialog => { dialogs++; await dialog.accept() })
      await filled.getByRole('button', { name: new RegExp(label) }).click()
      assert.equal(dialogs, 4); assert.equal(await first.locator('tr[data-work-id]').count(), 1)
      await page.evaluate(() => { localStorage.setItem('saveStateTest', '1'); localStorage.setItem('delay', '1') })
      const save = page.getByRole('button', { name: lang === 'ua' ? 'ЗБЕРЕГТИ' : 'ULOŽIT', exact: true })
      assert.equal(await save.isEnabled(), true)
      await save.click()
      await page.getByText(lang === 'ua' ? 'Збереження…' : 'Ukládání…').first().waitFor()
      await page.waitForFunction(() => window.saved?.revision === 2)
      await page.waitForFunction(() => document.querySelector('.estimate-disclosure-header .save-state--saved') !== null)
      const saved = await page.evaluate(() => window.saved.document.rows.work)
      assert.deepEqual(saved.map(row => row.id), [2, 3, 4])
      assert.deepEqual(saved.map(row => row.source.groupKey), ['wall-key', 'wall-key', 'other-key'])
      await page.reload(); await groups.first().waitFor()
      assert.deepEqual(await groups.locator('tr[data-work-id] td:first-child input').evaluateAll(inputs => inputs.map(input => input.value)), ['Second', 'Other'])
      assert.equal(await groups.first().locator('.estimate-group-total td').innerText(), '200,00 Kč')
      assert.equal(await page.locator('.estimate-tax-summary output').innerText(), '400,00 Kč')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
