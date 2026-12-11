// FIX-OBJECT-FIELDS-01: «Відомості про об'єкт». Fields with an existing write path (save_project_brief) accept typing,
// keep focus and caret, and save; Клієнт has no write path and is shown as view-only with the reason above the form and on focus.
// Runs with RENOVATION_PLAYWRIGHT / RENOVATION_CHROME like the other browser tests, and falls back to the installed playwright package.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const PARITY = '26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5'
let chromium = null
try { ({ chromium } = await import(process.env.RENOVATION_PLAYWRIGHT ? pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href : 'playwright')) } catch { chromium = null }
const skip = chromium ? false : 'Playwright not installed'

async function withBrowser(run) {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa', logLevel: 'error' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ headless: true, ...(process.env.RENOVATION_CHROME ? { executablePath: process.env.RENOVATION_CHROME } : {}) })
    await run(browser, `http://127.0.0.1:${server.httpServer.address().port}`)
  } finally { await browser?.close(); await server.close() }
}
async function openBrief(browser, base, width, contact = '+420 777 111 222') {
  const page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(8000)
  const errors = []; page.on('pageerror', error => errors.push(String(error)))
  await page.goto(`${base}/tests/fixtures/object-parity01.html?contact=${encodeURIComponent(contact)}#projects?project=${PARITY}&tab=estimate`)
  await page.locator('.object-screen').waitFor()
  await page.locator('#f-email:not([disabled])').waitFor()
  return { page, errors }
}
/* Types one character at a time and checks that focus stays on the same DOM node after every key. */
async function typeKeepingFocus(page, selector, text) {
  const field = page.locator(selector)
  await field.scrollIntoViewIfNeeded()
  const box = await field.boundingBox()
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [box.x + box.width / 2, box.y + box.height / 2])
  assert.equal(hit, selector.slice(1), `nothing covers ${selector}`)
  await field.click()
  await page.evaluate(id => { window.__node = document.getElementById(id) }, selector.slice(1))
  assert.equal(await page.evaluate(() => document.activeElement === window.__node), true, `${selector} focused after click`)
  for (const ch of text) {
    await page.keyboard.type(ch)
    assert.equal(await page.evaluate(id => document.activeElement === window.__node && document.getElementById(id) === window.__node, selector.slice(1)), true, `${selector} keeps the same focused node after "${ch}"`)
  }
}

test('Email field: focus, typing, caret editing and no remount at 1280 and 390 px', { skip }, async () => {
  await withBrowser(async (browser, base) => {
    for (const width of [1280, 390]) {
      const { page, errors } = await openBrief(browser, base, width)
      const email = page.locator('#f-email')
      assert.deepEqual(await email.evaluate(el => [el.type, el.inputMode, el.autocomplete, el.getAttribute('autocapitalize'), el.spellcheck, el.readOnly, el.disabled]), ['text', 'email', 'email', 'none', false, false, false])
      await typeKeepingFocus(page, '#f-email', 'vira@example.com')
      assert.equal(await email.inputValue(), 'vira@example.com')
      assert.equal(await email.evaluate(el => el.selectionStart), 16)
      await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.type('X')
      assert.equal(await email.inputValue(), 'vXira@example.com', `caret edit in the middle at ${width}px`)
      assert.equal(await email.evaluate(el => el.selectionStart), 2)
      assert.deepEqual(errors, [])
      await page.close()
    }
  })
})

test('Телефон and Адреса accept typing; Клієнт stays read only with a visible reason', { skip }, async () => {
  await withBrowser(async (browser, base) => {
    for (const width of [1280, 390]) {
      const { page } = await openBrief(browser, base, width, '')
      await typeKeepingFocus(page, '#f-phone', '+420 777 123 456')
      assert.equal(await page.locator('#f-phone').inputValue(), '+420 777 123 456')
      await typeKeepingFocus(page, '#f-address', 'Praha 4, Na Pankráci 12')
      assert.equal(await page.locator('#f-address').inputValue(), 'Praha 4, Na Pankráci 12')
      await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.type('X')
      assert.equal(await page.locator('#f-address').inputValue(), 'PXraha 4, Na Pankráci 12')
      assert.equal(await page.locator('#f-customer').evaluate(el => el.readOnly), true)
      await page.close()
    }
  })
})

test('brief edits save through save_project_brief, invalid email is caught on blur and blocks the save', { skip }, async () => {
  await withBrowser(async (browser, base) => {
    const { page } = await openBrief(browser, base, 1280)
    const email = page.locator('#f-email'), save = page.getByRole('button', { name: 'Зберегти', exact: true })
    await email.click(); await page.keyboard.type('vira@example')
    await page.locator('#f-address').click()
    await page.getByText('Перевірте email').first().waitFor()
    assert.equal(await email.getAttribute('aria-invalid'), 'true')
    await save.click()
    await page.getByRole('alert').filter({ hasText: 'Перевірте email, площу' }).waitFor()
    assert.equal(await page.evaluate(() => window.saves.filter(s => s.name === 'save_project_brief').length), 0, 'invalid email never reaches the RPC')

    await email.click(); await page.keyboard.press('End'); await page.keyboard.type('.com  ')
    await save.click()
    await page.locator('.pill', { hasText: /^Збережено$/ }).waitFor()
    const call = await page.evaluate(() => window.saves.filter(s => s.name === 'save_project_brief').at(-1))
    assert.equal(call.params.p_expected_revision, 1)
    assert.equal(call.params.p_brief.customer_contact, '+420 777 111 222, vira@example.com', 'email trimmed and joined with the phone')
    assert.deepEqual(call.params.p_brief.measurements, { area_m2: 39, rooms: 4 }, 'fields the card does not edit are kept')
    assert.equal(await email.inputValue(), 'vira@example.com')
    await page.close()
  })
})

test('view-only fields: aria-readonly, reason above the form without scrolling, click keeps value and shows the reason; no horizontal scroll in light and dark', { skip }, async () => {
  await withBrowser(async (browser, base) => {
    for (const scheme of ['light', 'dark']) for (const width of [1280, 390]) {
      const { page } = await openBrief(browser, base, width)
      await page.emulateMedia({ colorScheme: scheme })
      const customer = page.locator('#f-customer'), note = page.getByTestId('brief-viewonly')
      assert.equal(await customer.getAttribute('aria-readonly'), 'true')
      assert.equal(await customer.evaluate(el => [el.readOnly, el.disabled, getComputedStyle(el).cursor].join()), 'true,false,default')
      assert.match(await note.innerText(), /Тільки перегляд: назву й клієнта можна буде змінити після ORDER-02A/)
      const noteBox = await note.boundingBox(), fieldBox = await customer.boundingBox()
      assert.ok(noteBox.y < fieldBox.y, 'reason is above the fields')
      await customer.scrollIntoViewIfNeeded()
      assert.equal(await note.evaluate(el => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && !!hit && el.contains(hit) }), true, `reason visible and not covered together with the field at ${width}px ${scheme}`)
      const before = await customer.inputValue()
      await customer.click(); await page.keyboard.type('zzz'); await page.keyboard.press('Backspace')
      assert.equal(await customer.inputValue(), before, 'typing does not change a view-only field')
      const tip = page.locator('#f-customer-tip')
      assert.equal(await tip.isVisible(), true, 'reason shown on focus')
      assert.match(await tip.innerText(), /ORDER-02A/)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `no horizontal scroll at ${width}px ${scheme}`)
      await page.close()
    }
  })
})

test('empty view-only value reads «не вказано»; purchase and delivery save through save_project_brief', { skip }, async () => {
  await withBrowser(async (browser, base) => {
    const { page } = await openBrief(browser, base, 1280)
    await page.getByRole('radio', { name: 'Замовник' }).first().click()
    await page.getByRole('radio', { name: 'Постачальник' }).click()
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
    await page.locator('.pill', { hasText: /^Збережено$/ }).waitFor()
    const call = await page.evaluate(() => window.saves.filter(s => s.name === 'save_project_brief').at(-1))
    assert.equal(call.params.p_brief.material_purchasing_responsibility, 'customer')
    assert.equal(call.params.p_brief.delivery_responsibility, 'supplier')
    assert.equal(call.params.p_brief.customer_contact, '+420 777 111 222', 'untouched contact text is sent back unchanged')
    assert.equal(await page.getByRole('radio', { name: 'Постачальник' }).getAttribute('aria-checked'), 'true')
    assert.equal(await page.locator('#f-budget').getAttribute('placeholder'), '350 000', 'editable fields keep their example')
    await page.close()
    const p2 = await browser.newPage(); await p2.goto(`${base}/tests/fixtures/object-parity01.html?customer=#projects?project=${PARITY}&tab=estimate`); await p2.locator('#f-customer').waitFor()
    assert.equal(await p2.locator('#f-customer').getAttribute('placeholder'), 'не вказано')
    await p2.close()
  })
})
