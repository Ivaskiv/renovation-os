import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('cost category table preserves edits, save, navigation guard and responsive navigation', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440,390]) for (const lang of ['ua','cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width === 390 }); page.setDefaultTimeout(8000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-cost01.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   const nav=page.locator('nav:has(.object-stage-rail)'); await nav.waitFor(); if (!ua) await page.getByRole('button',{name:'CZ',exact:true}).click()
   assert.equal(await page.locator('.workspace-other-views').count(),0);assert.equal(await nav.locator('.object-view-links button').count(),1)
   assert.equal(await page.locator('.estimate-cost-categories tr').count(),4);assert.equal(await page.locator('.estimate-cost-inputs details > summary').count(),0)
   assert.equal(await page.locator('.estimate-cost-icon svg').count(),4); assert.equal(await page.locator('.estimate-financial-metrics > div').evaluateAll(elements => new Set(elements.map(el => Math.round(el.getBoundingClientRect().top))).size), width === 1440 ? 1 : 3); assert.equal(await page.locator('.estimate-financial-metrics > div').count(),4); assert.equal(await page.locator('.estimate-cost-inputs .calculator-section > div:not([hidden])').count(),0); assert.equal(await page.locator('.estimate-close-cost-editor').count(),0)
   assert.equal(await page.locator('.estimate-summary-missing > p').count(),1)
   const checks=page.locator('.owner-preparation');await checks.locator('summary').click();assert.equal(await checks.locator('.wizard-help').count(),7);await checks.locator('summary').click()
   const summaryHint=page.locator('.estimate-summary-heading .financial-hint'), summaryToggle=summaryHint.locator('summary'), summaryPopup=summaryHint.locator('p'); const activate=async locator => width === 390 ? locator.tap() : locator.click();
   await activate(summaryToggle); assert.equal(await summaryPopup.isVisible(),true); await activate(summaryPopup); assert.equal(await summaryPopup.isVisible(),true); await activate(page.locator('.estimate-summary-heading h3')); assert.equal(await summaryPopup.isVisible(),false);
   await activate(summaryToggle); await activate(summaryToggle); assert.equal(await summaryPopup.isVisible(),false); await activate(summaryToggle); await page.keyboard.press('Escape'); assert.equal(await summaryPopup.isVisible(),false); assert.equal(await summaryToggle.evaluate(el=>document.activeElement===el),true)
   const costs=page.locator('.estimate-cost-inputs'), transport=page.locator('.estimate-cost-categories tr').nth(1)
   assert.equal(await costs.getByRole('button',{name:ua?'Редагувати витрати':'Upravit náklady',exact:true}).count(),1)
   assert.equal(await costs.locator('.estimate-cost-categories button').count(),0)
   const materials=costs.locator('.estimate-cost-categories tr').first();assert.match(await materials.innerText(),/100,00/);assert.match(await materials.innerText(),ua?/неповні дані/:/neúplné údaje/)
   const open=costs.getByRole('button',{name:ua?'Редагувати витрати':'Upravit náklady',exact:true})
   for (const section of ['materials','transport','labor','other']) { await open.click(); const picker=page.getByRole('dialog',{name:ua?'Прогноз витрат':'Prognóza nákladů'}); await picker.getByLabel(ua?'Категорія витрат':'Kategorie nákladů').selectOption(section); await picker.getByRole('button',{name:ua?'РЕДАГУВАТИ КАТЕГОРІЮ':'UPRAVIT KATEGORII'}).click(); assert.equal(await costs.locator(`[id$="-${section}"]`).isVisible(),true); await costs.getByRole('button',{name:ua?'Закрити':'Zavřít',exact:true}).click(); assert.equal(await costs.locator(`[id$="-${section}"]`).isVisible(),false) }
   await open.click()
   let forecast=page.getByRole('dialog',{name:ua?'Прогноз витрат':'Prognóza nákladů'})
   assert.equal(await forecast.getByLabel(ua?'Категорія витрат':'Kategorie nákladů').locator('option').count(),4)
   await forecast.getByLabel(ua?'Категорія витрат':'Kategorie nákladů').selectOption('transport');await forecast.getByRole('button',{name:ua?'РЕДАГУВАТИ КАТЕГОРІЮ':'UPRAVIT KATEGORII'}).click()
   const editor=page.locator('.estimate-cost-inputs .calculator-section > div:not([hidden])'); const amount=editor.getByLabel(ua?'Сума':'Částka');await amount.fill('25')
   await nav.getByRole('button',{name:ua?'Зведення':'Přehled',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.waitFor();await dialog.getByRole('button',{name:ua?'Залишитися':'Zůstat',exact:true}).click();assert.equal(await amount.inputValue(),'25')
   await page.locator('.workspace-sticky-bar .save-state--dirty').click();await page.locator('.workspace-sticky-bar .save-state--saved').waitFor();await page.reload();if (!ua) await page.getByRole('button',{name:'CZ',exact:true}).click();await open.click(); forecast=page.getByRole('dialog',{name:ua?'Прогноз витрат':'Prognóza nákladů'}); await forecast.getByLabel(ua?'Категорія витрат':'Kategorie nákladů').selectOption('transport'); await forecast.getByRole('button',{name:ua?'РЕДАГУВАТИ КАТЕГОРІЮ':'UPRAVIT KATEGORII'}).click();assert.equal(await page.locator('.estimate-cost-inputs .calculator-section > div:not([hidden])').getByLabel(ua?'Сума':'Částka').inputValue(),'25')
   await page.locator('.estimate-financial-settings > summary').click(); assert.equal(await page.locator('.estimate-price-margin h3').count(),0); assert.equal(await page.locator('.estimate-financial-settings > summary .margin-help').count(),1); const infoMarks=page.locator('.calculator .financial-hint > summary, .estimate-financial-settings > summary .margin-help'); for (const mark of await infoMarks.all()) { assert.equal((await mark.innerText()).trim(),'ⓘ'); const style=await mark.evaluate(el => ({font:parseFloat(getComputedStyle(el).fontSize), top:parseFloat(getComputedStyle(el).top), background:getComputedStyle(el).backgroundColor, border:getComputedStyle(el).borderTopWidth})); assert.equal(style.font,14); assert.ok(style.top < 0); assert.equal(style.background,'rgba(0, 0, 0, 0)'); assert.equal(style.border,'0px') } const hint=page.locator('.estimate-financial-settings > summary .margin-help'), tip=page.locator('.margin-hint > p'); await hint.click(); assert.equal(await tip.isVisible(),true); assert.equal(await page.locator('dialog[open]').count(),0); await hint.click(); assert.equal(await tip.isVisible(),false)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
