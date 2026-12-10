import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('unsaved estimate guards navigation, close and sign out using the real save owner', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(6000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-save-ux09.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   await page.locator('.estimate-group-toggle').first().click()
   const input = page.locator('.estimate-sheet tr[data-work-id] input').nth(1); await input.waitFor()
   if (!ua) await page.getByRole('button', { name: 'CZ', exact: true }).click()
   const rail = page.locator('.object-stage-rail'), invoice = rail.getByRole('button', { name: ua ? 'Фактури та оплати' : 'Faktury a platby' }), dlg = page.getByRole('dialog')
   const stay = () => dlg.getByRole('button', { name: ua ? 'Залишитися' : 'Zůstat', exact: true }), discard = () => dlg.getByRole('button', { name: ua ? 'Не зберігати' : 'Neukládat', exact: true }), save = () => dlg.getByRole('button', { name: ua ? 'Зберегти' : 'Uložit', exact: true })
   await input.fill('123'); await invoice.click(); await dlg.waitFor(); assert.match(page.url(), /tab=estimate/); assert.equal(await dlg.getByRole('button').count(), 3)
   await stay().click(); assert.equal(await input.inputValue(), '123'); assert.match(page.url(), /tab=estimate/)
   await invoice.click(); await discard().click(); assert.match(page.url(), /tab=invoice/); await rail.getByRole('button', { name: ua ? 'Кошторис' : 'Rozpočet' }).click(); assert.equal(await input.inputValue(), '100'); assert.equal(await page.evaluate(() => sessionStorage.getItem('calls')), null)
   await input.fill('234'); await invoice.click(); await save().click(); assert.match(page.url(), /tab=estimate/); assert.equal(await save().isDisabled(), true); await page.waitForURL(/tab=invoice/); assert.equal(await page.evaluate(() => sessionStorage.getItem('calls')), '1'); await rail.getByRole('button', { name: ua ? 'Кошторис' : 'Rozpočet' }).click(); assert.equal(await input.inputValue(), '234')
   await input.fill('345'); await page.evaluate(() => sessionStorage.setItem('mode', 'error')); await invoice.click(); await save().click(); await dlg.getByRole('alert').waitFor(); assert.match(page.url(), /tab=estimate/); assert.equal(await input.inputValue(), '345'); await stay().click()
   await page.evaluate(() => sessionStorage.setItem('mode', 'conflict')); await invoice.click(); await save().click(); await dlg.getByRole('alert').waitFor(); assert.equal(await save().isDisabled(), true); assert.match(page.url(), /tab=estimate/); await stay().click(); assert.equal(await input.inputValue(), '345')
   await page.getByRole('button', { name: ua ? 'ЗАКРИТИ КАЛЬКУЛЯТОР' : 'ZAVŘÍT KALKULAČKU' }).click(); await dlg.waitFor(); await stay().click(); assert.equal(await input.inputValue(), '345')
   await invoice.click(); await discard().click(); await page.waitForURL(/tab=invoice/); await rail.getByRole('button', { name: ua ? 'Кошторис' : 'Rozpočet' }).click(); await page.locator('.estimate-group-toggle').first().click(); await page.waitForFunction(() => document.querySelectorAll('.estimate-sheet tr[data-work-id] input')[1]?.value === '777')
   await input.fill('345'); await page.getByRole('button', { name: ua ? 'ЗАКРИТИ КАЛЬКУЛЯТОР' : 'ZAVŘÍT KALKULAČKU' }).click(); await discard().click(); assert.equal(await page.locator('.calculator').count(), 0)
   await page.getByRole('button', { name: ua ? 'ВІДКРИТИ КАЛЬКУЛЯТОР' : 'OTEVŘÍT KALKULAČKU' }).click(); await page.locator('.estimate-group-toggle').first().click(); await input.waitFor(); assert.equal(await input.inputValue(), '777')
   await input.fill('456'); await page.goBack(); await dlg.waitFor(); assert.match(page.url(), /tab=estimate/); await stay().click(); assert.equal(await input.inputValue(), '456')
   await page.evaluate(() => window.scrollTo(0, 0)); await page.locator('.profile-menu summary').click(); await page.getByRole('button', { name: ua ? 'ВИЙТИ' : 'ODHLÁSIT SE', exact: true }).focus(); await page.getByRole('button', { name: ua ? 'ВИЙТИ' : 'ODHLÁSIT SE', exact: true }).press('Enter'); await dlg.waitFor(); await stay().click(); assert.equal(await page.evaluate(() => document.body.dataset.signedOut), undefined); assert.equal(await input.inputValue(), '456')
   if (!await page.locator('.profile-menu').evaluate(el => el.open)) await page.locator('.profile-menu summary').click(); await page.getByRole('button', { name: ua ? 'ВИЙТИ' : 'ODHLÁSIT SE', exact: true }).focus(); await page.getByRole('button', { name: ua ? 'ВИЙТИ' : 'ODHLÁSIT SE', exact: true }).press('Enter'); await discard().click(); assert.equal(await page.evaluate(() => document.body.dataset.signedOut), 'yes')
   await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
