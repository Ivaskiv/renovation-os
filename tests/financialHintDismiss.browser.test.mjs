import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

test('financial summary hint dismisses on outside interaction and stays accessible', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
    for (const mobile of [false, true]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width: mobile ? 390 : 1440, height: 900 }, hasTouch: mobile, isMobile: mobile })
      try {
        await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-cost01.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
        if (lang === 'cz') await page.getByRole('button', { name: 'CZ', exact: true }).click()
        const hint = page.locator('.estimate-summary-heading .financial-hint')
        const toggle = hint.locator('summary')
        const popup = hint.locator('p')
        const outside = page.locator('.estimate-summary-heading h3')
        const activate = locator => mobile ? locator.tap() : locator.click()
        await toggle.waitFor()
        assert.equal(await toggle.getAttribute('aria-label'), lang === 'ua' ? 'Про розрахунок витрат і прибутку' : 'O výpočtu nákladů a zisku')
        await activate(toggle); assert.equal(await popup.isVisible(), true)
        await activate(popup); assert.equal(await popup.isVisible(), true)
        await activate(outside); assert.equal(await popup.isVisible(), false)
        await activate(toggle); await activate(toggle); assert.equal(await popup.isVisible(), false)
        await toggle.focus(); await page.keyboard.press('Enter'); assert.equal(await popup.isVisible(), true)
        await page.keyboard.press('Escape'); assert.equal(await popup.isVisible(), false)
        assert.equal(await toggle.evaluate(el => document.activeElement === el), true)
        await page.keyboard.press('Space'); assert.equal(await popup.isVisible(), true)
        const outsideButton = page.locator('.estimate-owner-summary > header .brief-toggle')
        await outsideButton.focus(); await page.keyboard.press('Enter')
        assert.equal(await popup.isVisible(), false, 'keyboard activation outside closes the hint')
        await outsideButton.click()
        const hints = [page.locator('.estimate-disclosure-header .financial-hint').first(), page.locator('.estimate-summary-missing .financial-hint'), page.locator('.margin-hint')]
        for (const item of hints) {
          const control = item.locator('summary'), content = item.locator('p')
          await activate(control); assert.equal(await content.isVisible(), true)
          assert.ok((await content.innerText()).trim().length > 10)
          const box = await content.boundingBox(); assert.ok(box && box.x >= 0 && box.x + box.width <= (mobile ? 391 : 1441), JSON.stringify({box, mobile, lang, label: await control.getAttribute('aria-label')}))
          assert.equal(await page.locator('dialog[open]').count(), 0)
          await activate(content); assert.equal(await content.isVisible(), true)
          await activate(outside); assert.equal(await content.isVisible(), false)
          await activate(control); await activate(control); assert.equal(await content.isVisible(), false)
          await control.focus(); await page.keyboard.press('Enter'); assert.equal(await content.isVisible(), true)
          await page.keyboard.press('Escape'); assert.equal(await content.isVisible(), false)
          assert.equal(await control.evaluate(el => document.activeElement === el), true)
        }
      } finally { await page.close() }
    }
  } finally { await browser?.close(); await server.close() }
})

test('test-estimate example hints use the same anchored dismissal', async () => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
  try {
    await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
    for (const mobile of [false, true]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width: mobile ? 390 : 1440, height: 900 }, hasTouch: mobile })
      try {
        await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&lang=${lang}&project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5`)
        const activate = locator => mobile ? locator.tap() : locator.click()
        const example = page.getByRole('button', { name: lang === 'ua' ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR' })
        const exampleHint = page.getByLabel(lang === 'ua' ? 'Про приклад кошторису' : 'O vzoru rozpočtu')
        await activate(exampleHint); assert.equal(await exampleHint.locator('..').locator('p').isVisible(), true); await activate(example); assert.equal(await exampleHint.locator('..').locator('p').isVisible(), false)
        await page.locator('.estimate-edit-costs').click(); await page.locator('.forecast-edit-categories').click()
        const sample = page.locator('[data-sample-cost] .financial-hint').first(), toggle = sample.locator('summary'), popup = sample.locator('p')
        await activate(toggle); assert.equal(await popup.isVisible(), true); await activate(popup); assert.equal(await popup.isVisible(), true); await page.keyboard.press('Escape'); assert.equal(await popup.isVisible(), false)
      } finally { await page.close() }
    }
  } finally { await browser?.close(); await server.close() }
})
