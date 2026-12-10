import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('wizard contextual help uses the global panel without changing wizard state', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width === 390, isMobile: width === 390 })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
      const wizard = page.locator('.fanda-wizard')
      if (lang === 'cz') await page.getByRole('button', { name: 'CZ', exact: true }).click()
      if (!(await page.locator('details.owner-preparation').evaluate(el => el.open))) await page.locator('details.owner-preparation > summary').click()
      await wizard.waitFor()
      await page.locator('.estimate-financial-settings > summary').click()
      const contract = page.locator('.estimate-price-margin input[inputmode=decimal]')
      await contract.fill('1234')
      const beforeStatus = await page.locator('.brief-header [role=status]').innerText()
      const before = await wizard.locator('progress').getAttribute('value')
      const state = await wizard.locator('li').allTextContents()
      const buttons = wizard.locator('.wizard-help')
      assert.equal(await buttons.count(), 7)
      for (const button of await buttons.all()) {
        assert.equal(await button.locator('img').count(), 1)
        assert.ok(await button.locator('img').evaluate(img => img.complete && img.naturalWidth > 0))
        assert.match(await button.locator('img').getAttribute('src'), /renovation-ai-assistant-png/)
        assert.deepEqual(await button.locator('img').evaluate(img => [img.getBoundingClientRect().width, img.getBoundingClientRect().height]), [30, 30])
        assert.equal(await button.evaluate(el => { const card = el.closest('li'), label = card.firstElementChild.getBoundingClientRect(), icon = el.getBoundingClientRect(); return label.right <= icon.left + 1 }), true)
        assert.equal(await button.evaluate(el => getComputedStyle(el).borderRadius), '50%')
      }
      assert.equal(await page.locator('.ai-launcher').count(), 1)
      assert.match(await page.locator('.ai-launcher img').getAttribute('src'), /renovation-ai-assistant\.png/)
      assert.equal(await page.locator('.ai-panel').count(), 0)
      const expected = lang === 'ua' ? ['ЗБЕРЕГТИ', 'рішення перевірки', 'створення або імпорту', 'РЕДАГУВАТИ ВИТРАТИ', 'підтвердження ціни', 'поки недоступні', 'автоматичне повідомлення'] : ['ULOŽIT', 'rozhodnutí o kontrole', 'vytvoření nebo importu', 'UPRAVIT NÁKLADY', 'potvrzení ceny', 'zatím nejsou dostupné', 'automatická zpráva']
      for (let i = 0; i < 7; i++) {
        const button = buttons.nth(i)
        await button.scrollIntoViewIfNeeded()
        if (width === 1440) {
          await button.hover()
          const tooltip = wizard.locator('[role=tooltip]').nth(i)
          assert.equal(await tooltip.isVisible(), true)
          assert.ok((await tooltip.innerText()).length > 10)
          const box = await tooltip.boundingBox()
          assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 900)
          await button.focus()
          assert.equal(await tooltip.isVisible(), true)
          await page.keyboard.press('Escape')
          assert.equal(await tooltip.isVisible(), false)
          if (i === 0) { await button.focus(); await page.keyboard.press('Enter') } else await button.click()
        } else await button.tap()
        const panel = page.getByRole('dialog', { name: 'RENOVATION AI' })
        await panel.waitFor()
        assert.match(await panel.innerText(), new RegExp(expected[i], 'i'))
        assert.match(await panel.innerText(), new RegExp((lang === 'ua' ? 'Крок ' : 'Krok ') + (i + 1) + ' / 7'))
        assert.ok((await panel.innerText()).includes(await wizard.locator('li').nth(i).locator('small').innerText()))
        assert.equal(await page.locator('dialog:modal').count(), 1)
        const box = await panel.boundingBox()
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 900)
        await page.keyboard.press('Escape')
        assert.equal(await panel.count(), 0)
        assert.equal(await button.evaluate(el => document.activeElement === el), true)
      }
      assert.equal(await contract.inputValue(), '1234')
      assert.equal(await page.locator('.brief-header [role=status]').innerText(), beforeStatus)
      await page.getByText(lang === 'ua' ? 'Перевірка та аналіз' : 'Kontrola a analýza', { exact: true }).click()
      await page.getByRole('button', { name: lang === 'ua' ? 'РЕДАГУВАТИ ВИТРАТИ' : 'UPRAVIT NÁKLADY', exact: true }).click()
      const forecast = page.locator('dialog.estimate-calc-dialog:modal')
      await forecast.waitFor()
      assert.equal(await buttons.first().evaluate(el => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el }), false)
      await page.keyboard.press('Escape')
      assert.equal(await forecast.count(), 0)
      assert.equal(await wizard.locator('progress').getAttribute('value'), before)
      assert.deepEqual(await wizard.locator('li').allTextContents(), state)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
