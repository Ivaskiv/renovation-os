import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('project header remains usable at desktop and mobile widths in both languages', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ plugins: [{ name: 'header-fixture-fields', enforce: 'pre', transform(code, id) { return id.endsWith('/tests/fixtures/fanda-ui03.tsx') ? code.replace("customer_name: 'Client', state: 'DRAFT'", "customer_name: 'Client', project_address: location.search.includes('long') ? 'DlouhaAdresaBezMezer0123456789012345678901234567890123456789' : 'Praha 3, Vzorová 12', requested_end_date: '2027-02-01', brief_revision: 1, customer_contact: null, project_type: null, work_description: null, measurements: null, customer_budget: null, customer_budget_currency: null, material_purchasing_responsibility: null, delivery_responsibility: null, requested_start_date: null, state: 'DRAFT'") : null } }], server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390, 320]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=${lang}`)
      const header = page.locator('.fanda-project-header')
      await header.getByRole('heading', { name: 'Fixture' }).waitFor()
      assert.doesNotMatch(await header.innerText(), /ПІДГОТОВКА|PŘÍPRAVA/)
      await header.getByText('Praha 3, Vzorová 12', { exact: true }).waitFor()
      const fields = header.locator('.fanda-project-field'); assert.equal(await fields.count(), 3)
      assert.match(await header.innerText(), /Client/); assert.match(await header.innerText(), /2027-02-01/)
      const boxes = await fields.evaluateAll(nodes => nodes.map(node => ({ ...node.getBoundingClientRect().toJSON(), text: node.textContent, scroll: node.scrollWidth, client: node.clientWidth })))
      if (width === 1440) assert.ok(boxes.every(box => Math.abs(box.y - boxes[0].y) < 1), 'desktop metadata fits on one row')
      assert.ok(boxes.every(box => box.scroll <= box.client + 1), 'metadata is not clipped')
      assert.equal((await header.innerText()).split(lang === 'ua' ? 'Не вказано' : 'Neuvedeno').length - 1, 0)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      const nav = page.getByRole('navigation', { name: lang === 'ua' ? 'Навігація об’єкта' : 'Navigace stavby' })
      await page.locator('.object-stage-rail').getByRole('button', { name: lang === 'ua' ? 'Фактури та оплати' : 'Faktury a platby', exact: true }).click()
      assert.match(await header.innerText(), lang === 'ua' ? /Фактура клієнту/ : /Faktura zákazníkovi/)
      await header.getByRole('button', { name: lang === 'ua' ? 'Об’єкти' : 'Stavby', exact: true }).click()
      assert.equal(await header.count(), 0)
      await page.close()
    }
    const page = await browser.newPage({ viewport: { width: 320, height: 900 } })
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=ua&long=1`)
    const address = page.locator('.fanda-project-field').filter({ hasText: 'DlouhaAdresa' }); await address.waitFor()
    assert.match(await address.innerText(), /DlouhaAdresaBezMezer0123456789012345678901234567890123456789/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    assert.ok(await address.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await page.close()
  } finally { await browser?.close(); await server.close() }
})
