import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('financial card separates budget and profit; costs are compact and preserve state', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
 const { chromium }=await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'});let browser
 try { await server.listen();browser=await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
  for(const width of [1440,390]) for(const lang of ['ua','cz']) {
   const ua=lang==='ua',page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=${lang}`)
   const card=page.locator('.estimate-owner-summary'),costs=card.locator('.estimate-cost-inputs'), settings=card.locator('.estimate-financial-settings')
   await card.waitFor();assert.equal(await costs.getAttribute('open'),null);assert.equal(await settings.getAttribute('open'),null)
   const metrics=await card.locator(':scope > div > dl').innerText();assert.match(metrics,/500,00 Kč/);assert.match(metrics,/50,00 %/);assert.match(metrics,ua?/Бюджет клієнта/:/Rozpočet zákazníka/);assert.match(metrics,ua?/Різниця бюджету і кошторису/:/Rozdíl rozpočtu/)
   assert.equal(await card.getByRole('button',{name:ua?'Аналіз кошторису':'Analýza rozpočtu'}).isDisabled(),true)
   assert.equal(await page.getByRole('button',{name:ua?'+ ДОДАТИ РЯДОК':'+ PŘIDAT ŘÁDEK'}).count(),0)
   await costs.locator(':scope > summary').click();assert.equal(await costs.locator('.cost-section-toggle').count(),4)
   await costs.locator('.cost-section-toggle').first().click();const add=costs.locator('.calculator-section').first().getByRole('button',{name:ua?'+ ДОДАТИ РЯДОК':'+ PŘIDAT ŘÁDEK'});assert.equal(await add.isVisible(),true);await add.click();const input=costs.locator('.calculator-section').first().locator('.calculator-row').last().locator('input').first();await input.fill('Test material')
   await costs.locator(':scope > summary').click();await costs.locator(':scope > summary').click();assert.equal(await input.inputValue(),'Test material')
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.close()
  }
  const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?briefInfo`)
  const card=page.locator('.estimate-owner-summary');await card.waitFor();const parameters=page.locator('.estimate-project-info');assert.equal(await parameters.getAttribute('open'),null)
  let metrics=await card.locator(':scope > div > dl').innerText();assert.match(metrics,/350\s*000,00 Kč/);assert.match(metrics,/349\s*600,00 Kč/);assert.match(metrics,/—/)
  await page.getByRole('button',{name:'Розгорнути всі'}).click();await page.locator('.estimate-material-link').first().click();const dialog=page.getByRole('dialog');await dialog.getByLabel('Сума вручну, Kč').fill('50');await dialog.getByRole('button',{name:'ЗАСТОСУВАТИ'}).click();assert.match(await card.locator('.estimate-cost-inputs > summary').innerText(),/—/)
  await page.close()
 }finally{await browser?.close();await server.close()}
})
