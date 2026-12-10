import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('estimate section totals and each block save control stay in their headers', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&lang=${lang}&project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5`)
      const header = page.locator('.calculator > .estimate-disclosure-header'), state = header.locator('.save-state')
      await state.waitFor(); assert.equal(await state.evaluate(el => el.tagName), 'SPAN')
      assert.equal(await page.locator('.calculator .save-state').count(), 1)
      await page.getByRole('button', { name: ua ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR' }).click()
      const groups = page.locator('.estimate-sheet > .estimate-sheet-scroll > table > tbody')
      for (const [i, total] of ['34 700', '43 075', '84 330'].entries()) {
        const group = groups.nth(i), toggle = group.locator('.estimate-group-toggle')
        assert.match((await group.locator('.estimate-group-header-total').innerText()).replace(/[\u00a0\u202f]/g, ' '), new RegExp(total))
        await toggle.click(); assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
        assert.equal(await group.locator('tr[data-work-id]').count(), 0)
        assert.equal(await group.locator('.estimate-group-total').count(), 0)
        const bounds = await group.locator('.estimate-group-header-total').evaluate(el => { const a = el.getBoundingClientRect(), b = el.closest('.estimate-sheet-scroll').getBoundingClientRect(); return { left: a.left, right: a.right, edge: b.right, start: b.left } })
        assert.ok(bounds.left >= bounds.start - 1 && bounds.right <= bounds.edge + 1, JSON.stringify(bounds))
        assert.match((await group.locator('.estimate-group-header-total').innerText()).replace(/[\u00a0\u202f]/g, ' '), new RegExp(total))
        await toggle.click(); assert.equal(await group.locator('tr[data-work-id]').count(), 4)
      }
      await groups.first().locator('tr[data-work-id]').first().locator('td:nth-child(2) input').fill('400')
      assert.match((await groups.first().locator('.estimate-group-header-total').innerText()).replace(/[\u00a0\u202f]/g, ' '), /35 700/)
      const quantity = groups.first().locator('tr[data-work-id]').first().locator('td:nth-child(3) input')
      await quantity.fill('21'); assert.match((await groups.first().locator('.estimate-group-header-total').innerText()).replace(/[\u00a0\u202f]/g, ' '), /36 100/)
      await quantity.fill('invalid'); assert.equal(await groups.first().locator('.estimate-group-header-total').innerText(), '—')
      await quantity.fill('20')
      assert.equal(await state.evaluate(el => el.tagName), 'BUTTON')
      await state.click(); await page.waitForFunction(() => window.saved?.revision === 3)
      await page.waitForFunction(() => document.querySelector('.calculator > .estimate-disclosure-header .save-state')?.tagName === 'SPAN')
      const callsBefore = await page.evaluate(() => JSON.stringify(window.saved))
      await groups.first().locator('.estimate-group-toggle').click()
      assert.equal(await state.evaluate(el => el.tagName), 'SPAN'); assert.equal(await page.evaluate(() => JSON.stringify(window.saved)), callsBefore)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
      const brief = await browser.newPage({ viewport: { width, height: 900 } })
      await brief.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/order02b3.html?lang=${lang}`)
      await brief.evaluate(() => { localStorage.setItem('delay', '1') })
      const briefHeader = brief.locator('.brief-editor > .brief-header'), briefState = briefHeader.locator('.save-state')
      await briefState.waitFor(); assert.equal(await briefState.evaluate(el => el.tagName), 'SPAN')
      await brief.getByLabel(ua ? 'Контакт клієнта' : 'Kontakt na zákazníka').fill('Edit')
      assert.equal(await briefState.evaluate(el => el.tagName), 'BUTTON'); await briefState.click()
      await brief.waitForFunction(() => document.querySelector('.brief-header .save-state')?.classList.contains('save-state--saving'))
      await brief.waitForFunction(() => document.querySelector('.brief-header .save-state')?.classList.contains('save-state--saved'))
      assert.equal(await brief.evaluate(() => JSON.parse(localStorage.getItem('calls')).length), 1)
      assert.equal(await brief.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await brief.close()
    }
  } finally { await browser?.close(); await server.close() }
})
