import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('delete controls stay visible and clickable at the scroll edge', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 900, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?multiple`)
      const scroll = page.locator('.estimate-sheet > .estimate-sheet-scroll').first()
      await scroll.locator('tr[data-work-id]').first().waitFor()
      for (const position of ['start', 'end']) {
        await scroll.evaluate((el, position) => { el.scrollLeft = position === 'start' ? 0 : el.scrollWidth }, position)
        const buttons = scroll.locator('tr[data-work-id] .estimate-row-remove')
        assert.equal(await buttons.count(), 3)
        for (const button of await buttons.all()) {
          const geometry = await button.evaluate(el => {
            const r = el.getBoundingClientRect(), s = el.closest('.estimate-sheet-scroll').getBoundingClientRect()
            const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, scrollLeft: s.left, scrollRight: s.right, hit: el.contains(document.elementFromPoint(x, y)), x, y }
          })
          assert.ok(geometry.width >= 40 && geometry.height >= 40, JSON.stringify(geometry))
          assert.ok(geometry.left >= geometry.scrollLeft && geometry.right <= geometry.scrollRight && geometry.left >= 0 && geometry.right <= width, JSON.stringify(geometry))
          assert.ok(geometry.hit, JSON.stringify(geometry))
        }
        let confirmations = 0
        page.once('dialog', async dialog => { confirmations++; await dialog.dismiss() })
        const box = await buttons.first().boundingBox()
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        assert.equal(confirmations, 1)
        assert.equal(await scroll.locator('tr[data-work-id]').count(), 3)
      }
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
