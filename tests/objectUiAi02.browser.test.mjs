import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('one assistant surface, contextual checks and live margin in UA/CZ', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440,390]) for (const lang of ['ua','cz']) {
   const ua=lang==='ua', page=await browser.newPage({viewport:{width,height:900}}); page.setDefaultTimeout(8000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/ai-copilot-ui01.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   if (!ua) await page.getByRole('button',{name:'CZ',exact:true}).click()
   await page.locator('.estimate-financial-settings').waitFor()
   assert.equal(await page.getByRole('button',{name:ua?'Аналіз кошторису':'Analýza rozpočtu',exact:true}).count(),0)
   assert.equal(await page.getByText(ua?'Перевірка та аналіз':'Kontrola a analýza',{exact:true}).count(),0)
   await page.getByRole('button',{name:ua?'Відкрити AI-помічника':'Otevřít AI asistenta'}).click()
   const panel=page.getByRole('dialog',{name:ua?'Помічник':'Pomocník'})
   assert.equal(await panel.locator('button:disabled').count(),0)
   assert.match(await panel.innerText(),ua?/AI-аналіз ще не підключено/:/AI analýza zatím není připojena/)
   assert.match(await panel.innerText(),/200,00/)
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('analysisBody')),null)
   if(width===1440 && ua) await page.screenshot({path:'/tmp/renovation_object_ui_ai_02_after.png'})
   await panel.getByRole('button',{name:ua?'Закрити':'Zavřít'}).click()
   const checks=page.locator('.project-workspace-checks'); if (!await checks.locator('details').evaluate(el=>el.open)) await checks.locator('summary').click()
   assert.equal(await checks.locator('.wizard-help').count(),7)
   for(let i=0;i<7;i++){await checks.locator('.wizard-help').nth(i).click(); assert.match(await panel.innerText(),new RegExp((ua?'Крок ':'Krok ')+(i+1)+' / 7')); await panel.getByRole('button',{name:ua?'Закрити':'Zavřít'}).click()}
   await page.locator('.estimate-financial-settings > summary').click()
   const card=page.locator('.estimate-price-margin'), input=card.locator('input[inputmode=decimal]')
   assert.equal(await card.getByRole('button',{name:ua?'РОЗРАХУВАТИ':'VYPOČÍTAT'}).count(),0)
   await input.fill('1000'); assert.match(await card.innerText(),ua?/Межа витрат для цілі маржі \(не прогноз\):\s*750,00/:/Limit nákladů pro cílovou marži \(nejde o prognózu\):\s*750,00/)
   await card.getByRole('radio',{name:'20 %'}).check(); assert.match(await card.innerText(),/800,00/)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true)
   await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
