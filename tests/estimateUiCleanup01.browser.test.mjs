import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('estimate hides repeated explanations and empty counters while retaining help and editing', {skip:!process.env.RENOVATION_PLAYWRIGHT||!process.env.RENOVATION_CHROME}, async()=>{
 const {chromium}=await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href);const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'});let browser
 try {await server.listen();browser=await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
  for(const width of [1440,390]) for(const lang of ['ua','cz']) {
   const ua=lang==='ua',page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?lang=${lang}&briefInfo`)
   const sheet=page.locator('.estimate-sheet'),header=sheet.locator('.estimate-panel-heading');await header.waitFor()
   assert.doesNotMatch(await header.innerText(),ua?/Разом позиції кошторису/:/Celkem položky rozpočtu/)
   assert.match(await page.locator('.estimate-tax-summary').innerText(),/400,00 Kč/)
   const help=page.locator('.calculator-heading details');assert.equal(await help.getAttribute('open'),null);await help.locator('summary').click();assert.match(await help.innerText(),/2/)
   assert.equal(await sheet.locator('.estimate-sheet-actions + p').count(),0)
   const costs=page.locator('.estimate-cost-inputs');await costs.locator('summary').first().click()
   for(const toggle of await costs.locator('.cost-section-toggle').all()) assert.doesNotMatch(await toggle.innerText(),/·\s*0\s*·|·\s*0\s*$/)
   const first=sheet.locator('.estimate-group-heading').first();assert.match(await first.innerText(),/2\s*(поз\.|pol\.)/)
   await sheet.getByRole('button',{name:ua?'+ КАТЕГОРІЯ':'+ KATEGORIE'}).click();const dialog=page.getByRole('dialog');await dialog.getByLabel(ua?'Назва':'Název').fill('Test empty');await dialog.getByRole('button',{name:ua?'ЗАСТОСУВАТИ':'POUŽÍT'}).click()
   const empty=sheet.locator('.estimate-group-heading').last();assert.doesNotMatch(await empty.innerText(),/0\s*(поз\.|pol\.)/)
   await sheet.locator('.estimate-group-toggle').first().click();const input=page.getByLabel(ua?'Кільк. 6':'Mn. 6');await input.fill('3');await sheet.locator('.estimate-group-toggle').first().click();await sheet.locator('.estimate-group-toggle').first().click();assert.equal(await input.inputValue(),'3')
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.close()
  }
  for (const lang of ['ua','cz']) {
   const ua=lang==='ua',page=await browser.newPage({viewport:{width:390,height:900}})
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&lang=${lang}&project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5`)
   await page.getByRole('button',{name:ua?'ЗАПОВНИТИ ПРИКЛАД':'VYPLNIT VZOR'}).click();await page.locator('.estimate-cost-inputs > summary').click();await page.locator('.cost-section-toggle').first().click()
   const sample=page.locator('[data-sample-cost]').first(),info=sample.locator('.financial-hint');assert.equal(await info.getAttribute('open'),null);assert.doesNotMatch(await sample.locator('.calculator-row-top').innerText(),/Приклад|Příklad/);await info.locator('summary').click();assert.match(await info.innerText(),ua?/Приклад витрат/:/Příklad nákladů/);await page.close()
  }
 }finally{await browser?.close();await server.close()}
})
