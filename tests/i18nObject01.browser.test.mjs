import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const skip = !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false
const project = '26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5'

test('object screen UA→CZ fixture: dictionary coverage, navigation and unchanged user data', { skip }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true, args: ['--no-sandbox'] })
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const base = `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/object-parity01.html`
    const open = async (status = 'draft') => {
      await page.goto(`${base}?status=${status}#projects?project=${project}&tab=estimate`)
      await page.locator('.object-screen .rail').waitFor()
    }
    const missing = new Set()
    const collect = async () => {
      await page.waitForTimeout(400)
      for (const key of await page.locator('[data-component="MissingCs"] li').allTextContents()) missing.add(key)
    }
    const audit = async () => page.locator('.object-screen').evaluate(root => {
      const knownUser = Array.from(root.querySelectorAll('input[id$="-name"], #f-customer, #f-address')).map(el => el.value).filter(Boolean).sort((a, b) => b.length - a.length)
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      const nodes = []
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement
        if (!parent || parent.closest('[data-component="MissingCs"], datalist, script, style') || !parent.getClientRects().length) continue
        const value = knownUser.reduce((text, name) => text.split(name).join(''), node.textContent).trim()
        if (value) nodes.push(value)
      }
      return { total: nodes.length, cyrillic: nodes.filter(node => /[\u0400-\u04ff]/.test(node)) }
    })
    await open()
    const userValues = () => page.locator('.object-screen input[id$="-name"], .object-screen #f-customer, .object-screen #f-address').evaluateAll(nodes => nodes.map(n => n.value))
    const before = await userValues(), ua = await audit()
    await page.locator('.languages button').filter({ hasText: 'CZ' }).click()
    await page.locator('.object-screen [data-component="MissingCs"]').waitFor()
    const cz = await audit()
    assert.deepEqual(await userValues(), before)
    assert.equal(await page.locator('#f-name').inputValue(), 'Тестова ставба')
    assert.ok(cz.cyrillic.length < ua.cyrillic.length, 'CZ reduces Cyrillic UI without changing owner data')
    assert.match(await page.locator('.object-screen .top-row .pill').first().innerText(), /Rozpočet v1 · koncept/)
    const scenarios = { estimate: { ua, cz } }
    for (const stage of [2, 3, 4]) {
      await page.locator('.object-screen .rail button').nth(stage - 1).click()
      scenarios['draft stage ' + stage] = await audit()
    }
    await page.locator('.object-screen .rail button').first().click()
    await page.locator('.object-screen .calc-btn').first().click()
    scenarios.quantity = await audit()
    await page.keyboard.press('Escape')
    await page.locator('.object-screen .calc-main').click()
    scenarios.material = await audit()
    await page.keyboard.press('Escape')
    await page.locator('.object-screen .launcher').click()
    scenarios.assistant = await audit()
    await page.keyboard.press('Escape')
    await collect()
    await open('approved')
    await page.locator('.languages button').filter({ hasText: 'CZ' }).click()
    await page.locator('.object-screen .rail button').nth(3).click()
    scenarios.approvedInvoices = await audit()
    await collect()
    console.log('I18N_OBJECT_AUDIT ' + JSON.stringify({ scenarios, missing: [...missing].sort() }))
    if (scenarios.estimate.cz.cyrillic.length) assert.ok(missing.size > 0, 'untranslated copy is reported rather than invented')
    await page.close()
  } finally { await browser?.close(); await server.close() }
})
