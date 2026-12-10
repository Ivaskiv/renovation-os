import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('global assistant follows shell routes, language, modal and keyboard behavior', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' })
      const url = `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html`
      for (const route of ['overview', 'projects', 'shifts', 'finance']) {
        await page.goto(`${url}#${route}`)
        const launcher = page.locator('.ai-launcher')
        await launcher.waitFor()
        assert.equal(await launcher.count(), 1)
        const before = await launcher.boundingBox()
        assert.equal(before.width, width === 390 ? 56 : 64)
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
        const after = await launcher.boundingBox()
        assert.equal(after.y, before.y)
        assert.ok(after.right === undefined || after.x + after.width <= width)
        let requests = 0
        const count = () => requests++
        await page.waitForLoadState('networkidle')
        page.on('request', count)
        await launcher.focus(); await page.keyboard.press('Enter')
        const panel = page.getByRole('dialog', { name: 'RENOVATION AI' })
        await panel.waitFor()
        assert.equal(await panel.locator('button:disabled').count(), 4)
        assert.match(await panel.textContent(), /ще не підключено/)
        const box = await panel.boundingBox()
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 800)
        assert.equal(await panel.locator('.modal-close').evaluate(el => el === document.activeElement), true)
        await page.keyboard.press('Escape')
        assert.equal(await panel.count(), 0)
        assert.equal(await launcher.evaluate(el => el === document.activeElement), true)
        await launcher.click(); await panel.getByRole('button', { name: 'Закрити' }).click()
        assert.equal(requests, 0)
        page.off('request', count)
      }
      await page.goto(`${url}#overview`)
      await page.getByRole('button', { name: 'Видалити STAVBA' }).first().click()
      const existingDialog = page.locator('dialog.delete-dialog:modal')
      await existingDialog.waitFor()
      assert.equal(await page.locator('.ai-launcher').evaluate(el => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el }), false)
      await existingDialog.getByRole('button', { name: 'Закрити' }).click()
      await page.getByRole('button', { name: 'CZ', exact: true }).click()
      const cz = page.getByRole('button', { name: 'Otevřít AI asistenta' })
      await cz.click()
      assert.match(await page.getByRole('dialog').textContent(), /zatím není připojen/)
      await page.getByRole('button', { name: 'Zavřít', exact: true }).click()
      assert.equal(await cz.evaluate(el => el === document.activeElement), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
