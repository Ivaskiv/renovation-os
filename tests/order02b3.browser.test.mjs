import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('measurements editor preserves the complete revisioned brief', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/order02b3.html?lang=${lang}`)
      const area = page.getByLabel(lang === 'ua' ? "Площа об'єкта (м²)" : 'Plocha objektu (m²)')
      const rooms = page.getByLabel(lang === 'ua' ? 'Кількість кімнат' : 'Počet místností')
      const submit = page.locator('button[type=submit]')
      await area.waitFor(); assert.equal(await area.inputValue(), '72.5'); assert.equal(await rooms.inputValue(), '3')
      assert.equal(await page.locator('textarea').count(), 1)
      for (const [target, invalid] of [[area, '0'], [area, '-1'], [area, '1.234'], [area, 'NaN'], [area, 'Infinity'], [rooms, '-1'], [rooms, '1.2'], [rooms, 'Infinity']]) {
        await target.fill(invalid); assert.equal(await submit.isDisabled(), true); await page.getByRole('alert').waitFor()
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('calls') || '[]').length), 0)
        await target.fill(target === area ? '72.5' : '3')
      }
      await area.fill('80,25'); await rooms.fill('4'); await submit.click()
      await page.locator('.save-state--saved').waitFor()
      const calls = await page.evaluate(() => JSON.parse(localStorage.getItem('calls')))
      assert.equal(calls.length, 1); assert.equal(calls[0].name, 'save_project_brief'); assert.equal(calls[0].params.p_expected_revision, 0)
      assert.equal(Object.keys(calls[0].params.p_brief).length, 11)
      assert.deepEqual(calls[0].params.p_brief.measurements, { area_m2: 80.25, rooms: 4, extra: { ceiling: 2.8, notes: ['keep'] } })
      assert.equal(calls[0].params.p_brief.customer_contact, 'Contact'); assert.equal(calls[0].params.p_brief.customer_budget, 123.45)
      await page.reload(); await area.waitFor(); assert.equal(await area.inputValue(), '80.25'); assert.equal(await rooms.inputValue(), '4')
      await area.fill(''); await submit.click(); await page.locator('.save-state--saved').waitFor()
      const cleared = await page.evaluate(() => JSON.parse(localStorage.getItem('calls'))[1].params.p_brief.measurements)
      assert.deepEqual(cleared, { rooms: 4, extra: { ceiling: 2.8, notes: ['keep'] } })
      await page.evaluate(() => localStorage.setItem('mode', 'failure'))
      await area.fill('99,5'); await rooms.fill('8'); await submit.click(); await page.getByRole('alert').waitFor()
      assert.equal(await area.inputValue(), '99,5'); assert.equal(await rooms.inputValue(), '8')
      await page.evaluate(() => localStorage.setItem('mode', 'conflict'))
      await submit.click(); await page.getByRole('alert').filter({ hasText: lang === 'ua' ? 'іншому місці' : 'změněny jinde' }).waitFor()
      assert.equal(await area.inputValue(), '99,5'); assert.equal(await rooms.inputValue(), '8'); assert.equal(await submit.isDisabled(), true)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
