import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('tax mode changes follow the existing estimate navigation guard', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href); const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true }); const page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-save-ux09.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
  const summary = page.locator('.estimate-tax-summary'), rail = page.locator('.object-stage-rail'), dialog = page.getByRole('dialog')
  await summary.getByRole('button', { name: '+ Додати ПДВ' }).click(); await summary.getByLabel('Податковий режим').selectOption('STANDARD_12'); await rail.getByRole('button', { name: 'Фактури та оплати' }).click(); await dialog.getByRole('button', { name: 'Не зберігати' }).click(); await rail.getByRole('button', { name: 'Кошторис' }).click(); assert.equal(await summary.getByRole('button', { name: '+ Додати ПДВ' }).count(), 1)
  await summary.getByRole('button', { name: '+ Додати ПДВ' }).click(); await summary.getByLabel('Податковий режим').selectOption('STANDARD_21'); await rail.getByRole('button', { name: 'Фактури та оплати' }).click(); await dialog.getByRole('button', { name: 'Зберегти', exact: true }).click(); await page.waitForURL(/tab=invoice/); const totals = page.locator('.invoice-totals'); assert.match(await totals.innerText(), /42,00 Kč/); assert.match(await totals.innerText(), /242,00 Kč/); assert.doesNotMatch(await totals.innerText(), /Не визначено|До сплати/); await page.locator('.invoice-table input[type=checkbox]').uncheck(); assert.equal(await totals.locator(':scope > div').count(), 0); await rail.getByRole('button', { name: 'Кошторис' }).click(); assert.equal(await summary.getByLabel('Податковий режим').inputValue(), 'STANDARD_21'); await page.close()
 } finally { await browser?.close(); await server.close() }
})
