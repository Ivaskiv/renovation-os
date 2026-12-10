import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('row pencil and delete actions remain accessible and pencil focuses only its work name', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const lang of ['ua', 'cz']) for (const width of [1440, 900, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(2000)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?multiple&lang=${lang}`)
      const scroll = page.locator('.estimate-sheet > .estimate-sheet-scroll').first()
      const rows = scroll.locator('tr[data-work-id]')
      await rows.first().waitFor()
      const original = await rows.locator('td:first-child input').evaluateAll(inputs => inputs.map(input => input.value))
      const editLabel = lang === 'ua' ? 'Редагувати рядок' : 'Upravit řádek'
      const deleteLabel = lang === 'ua' ? 'Видалити рядок' : 'Odstranit řádek'
      for (const position of ['start', 'end']) {
        await scroll.evaluate((el, position) => { el.scrollLeft = position === 'start' ? 0 : el.scrollWidth }, position)
        for (const row of await rows.all()) {
          const edit = row.getByRole('button', { name: new RegExp(editLabel) })
          const remove = row.getByRole('button', { name: new RegExp(deleteLabel) })
          assert.equal(await edit.getAttribute('title'), editLabel)
          assert.equal(await remove.getAttribute('title'), deleteLabel)
          const boxes = []
          for (const button of [edit, remove]) {
            const geometry = await button.evaluate(el => {
              const r = el.getBoundingClientRect(), s = el.closest('.estimate-sheet-scroll').getBoundingClientRect()
              return { left: r.left, right: r.right, width: r.width, height: r.height, scrollLeft: s.left, scrollRight: s.right, hit: el.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)) }
            })
            assert.ok(geometry.width >= 40 && geometry.height >= 40 && geometry.left >= geometry.scrollLeft && geometry.right <= geometry.scrollRight && geometry.left >= 0 && geometry.right <= width && geometry.hit, JSON.stringify(geometry))
            boxes.push(geometry)
          }
          assert.ok(boxes[0].right <= boxes[1].left)
          if (position === 'end') {
            const amount = await row.locator('td').nth(4).boundingBox()
            assert.ok(amount.x + amount.width <= boxes[0].left + 1)
          }
        }
      }
      const second = rows.nth(1), edit = second.getByRole('button', { name: new RegExp(editLabel) })
      const box = await edit.boundingBox()
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      assert.equal(await second.locator('td:first-child input').evaluate(el => document.activeElement === el), true)
      assert.deepEqual(await rows.locator('td:first-child input').evaluateAll(inputs => inputs.map(input => input.value)), original)
      assert.equal(await page.locator('.estimate-disclosure-header .save-state--saved').count(), 1)
      await edit.focus(); await page.keyboard.press('Enter')
      assert.equal(await second.locator('td:first-child input').evaluate(el => document.activeElement === el), true)
      await edit.focus(); await page.keyboard.press('Space')
      assert.equal(await second.locator('td:first-child input').evaluate(el => document.activeElement === el), true)
      let dialogs = 0
      page.once('dialog', async dialog => { dialogs++; await dialog.dismiss() })
      await second.getByRole('button', { name: new RegExp(deleteLabel) }).click()
      assert.equal(dialogs, 1)
      assert.deepEqual(await rows.locator('td:first-child input').evaluateAll(inputs => inputs.map(input => input.value)), original)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
