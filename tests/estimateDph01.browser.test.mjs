import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('optional DPH uses billable estimate items and survives save, refresh and removal', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(6000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?lang=${lang}`)
   const summary = page.locator('.estimate-tax-summary'), save = page.locator('.calculator .save-state'); await summary.waitFor()
   const add = () => summary.getByRole('button', { name: ua ? '+ Додати ПДВ' : '+ Přidat DPH' }), select = () => summary.getByLabel(ua ? 'Податковий режим' : 'Daňový režim'), remove = () => summary.getByRole('button', { name: ua ? 'Прибрати ПДВ' : 'Odebrat DPH' })
   assert.match(await page.locator('.estimate-financial-metrics').innerText(), /400,00 Kč/); assert.equal(await select().count(), 0)
   await page.locator('.estimate-group-toggle').first().click(); await page.locator('.estimate-material-link').first().click(); const dialog = page.getByRole('dialog'); await dialog.getByLabel(ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč').fill('50'); await dialog.getByRole('button', { name: ua ? 'ЗАСТОСУВАТИ' : 'POUŽÍT' }).click(); assert.match(await page.locator('.estimate-financial-metrics').innerText(), /400,00 Kč/)
   await add().click(); await select().selectOption('STANDARD_12'); assert.match(await summary.innerText(), /48,00 Kč/); assert.match(await summary.innerText(), /448,00 Kč/)
   await save.click(); await page.locator('.calculator .save-state--saved').waitFor(); await page.reload(); await summary.waitFor(); assert.equal(await select().inputValue(), 'STANDARD_12'); assert.match(await summary.innerText(), /448,00 Kč/)
   await select().selectOption('STANDARD_21'); assert.match(await summary.innerText(), /84,00 Kč/); assert.match(await summary.innerText(), /484,00 Kč/); await save.click(); await page.locator('.calculator .save-state--saved').waitFor(); await page.reload(); assert.equal(await select().inputValue(), 'STANDARD_21')
   await select().selectOption('NON_PAYER'); assert.match(await summary.innerText(), ua ? /Не платник ПДВ/ : /Neplátce DPH/); assert.doesNotMatch(await summary.innerText(), /(?:^|\s)0,00 Kč|(?:^|\s)0 %/g); assert.match(await summary.innerText(), /400,00 Kč/); await save.click(); await page.locator('.calculator .save-state--saved').waitFor(); await page.reload(); assert.equal(await select().inputValue(), 'NON_PAYER')
   await select().selectOption('REVERSE_CHARGE'); assert.match(await summary.innerText(), /PDP/); assert.doesNotMatch(await summary.innerText(), /(?:^|\s)0,00 Kč|(?:^|\s)0 %/g)
   await save.click(); await page.locator('.calculator .save-state--saved').waitFor(); await page.reload(); assert.equal(await select().inputValue(), 'REVERSE_CHARGE')
   await remove().click(); await save.click(); await page.locator('.calculator .save-state--saved').waitFor(); await page.reload(); await add().waitFor(); assert.equal(await select().count(), 0); assert.doesNotMatch(await summary.innerText(), /Не визначено|Neurčeno|До сплати|K úhradě/)
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})

test('tax mode changes follow the existing estimate navigation guard', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href); const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true }); const page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-save-ux09.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
  const summary = page.locator('.estimate-tax-summary'), rail = page.locator('.object-stage-rail'), dialog = page.getByRole('dialog')
  await summary.getByRole('button', { name: '+ Додати ПДВ' }).click(); await summary.getByLabel('Податковий режим').selectOption('STANDARD_12'); await rail.getByRole('button', { name: 'Фактури та оплати' }).click(); await dialog.getByRole('button', { name: 'Не зберігати' }).click(); await rail.getByRole('button', { name: 'Кошторис' }).click(); assert.equal(await summary.getByRole('button', { name: '+ Додати ПДВ' }).count(), 1)
  await summary.getByRole('button', { name: '+ Додати ПДВ' }).click(); await summary.getByLabel('Податковий режим').selectOption('STANDARD_21'); await rail.getByRole('button', { name: 'Фактури та оплати' }).click(); await dialog.getByRole('button', { name: 'Зберегти', exact: true }).click(); await page.waitForURL(/tab=invoice/); const totals = page.locator('.invoice-totals'); assert.match(await totals.innerText(), /42,00 Kč/); assert.match(await totals.innerText(), /242,00 Kč/); assert.doesNotMatch(await totals.innerText(), /Не визначено|До сплати/); await page.locator('.invoice-table input[type=checkbox]').uncheck(); assert.equal(await totals.locator(':scope > div').count(), 0); await rail.getByRole('button', { name: 'Кошторис' }).click(); assert.equal(await summary.getByLabel('Податковий режим').inputValue(), 'STANDARD_21'); await page.close()
 } finally { await browser?.close(); await server.close() }
})
