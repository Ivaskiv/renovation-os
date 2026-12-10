import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('step 1 opens the existing editor independently of contextual help', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width === 390, hasTouch: width === 390 })
      await page.addInitScript(() => {
        const original = Element.prototype.scrollIntoView
        Element.prototype.scrollIntoView = function (...args) { if (this.matches('.estimate-work-list')) window.__estimateScrolls = (window.__estimateScrolls || 0) + 1; return original.apply(this, args) }
      })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
      const wizard = page.locator('.fanda-wizard')
      await page.locator('details.owner-preparation > summary').click()
      await wizard.waitFor()
      const contract = page.locator('.estimate-price-margin input[inputmode=decimal]')
      await contract.fill('1234')
      const state = await wizard.locator('li').allTextContents()
      const progress = await wizard.locator('progress').getAttribute('value')
      const step = wizard.getByRole('button', { name: '1. Кошторис', exact: true })
      await step.click()
      assert.equal(await page.evaluate(() => window.__estimateScrolls || 0), 1)
      for (const key of ['Enter', 'Space']) {
        await step.focus()
        await page.keyboard.press(key)
      }
      assert.equal(await page.evaluate(() => window.__estimateScrolls), 3)
      await wizard.locator('li').first().locator('small').click()
      assert.equal(await page.evaluate(() => window.__estimateScrolls), 4)
      await wizard.getByRole('button', { name: 'Допомога: Кошторис' }).click()
      await page.getByRole('dialog', { name: 'RENOVATION AI' }).waitFor()
      assert.equal(await page.evaluate(() => window.__estimateScrolls), 4)
      await page.keyboard.press('Escape')
      for (let i = 1; i < 7; i++) {
        await wizard.locator('li').nth(i).locator('span').first().click()
        assert.equal(await page.evaluate(() => window.__estimateScrolls), 4)
        assert.equal(await page.locator('.ai-panel').count(), 0)
      }
      assert.equal(await contract.inputValue(), '1234')
      assert.equal(await wizard.locator('progress').getAttribute('value'), progress)
      assert.deepEqual(await wizard.locator('li').allTextContents(), state)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html`)
      const completedWizard = page.locator('.fanda-wizard')
      await page.locator('details.owner-preparation > summary').click()
      await completedWizard.waitFor()
      assert.match(await completedWizard.locator('li').first().innerText(), /Виконано/)
      const completedProgress = await completedWizard.locator('progress').getAttribute('value')
      await completedWizard.getByRole('button', { name: '1. Кошторис', exact: true }).click()
      assert.equal(await page.evaluate(() => window.__estimateScrolls), 1)
      assert.equal(await completedWizard.locator('progress').getAttribute('value'), completedProgress)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
