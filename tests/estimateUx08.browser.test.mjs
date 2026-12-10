import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('example fills one coherent cost and margin draft safely', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
 const {chromium}=await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href); const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'}); let browser
 try { await server.listen(); browser=await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
  for(const width of [1440,390]) for(const lang of ['ua','cz']) { const ua=lang==='ua', page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?demo03&lang=${lang}&project=26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5`)
   const fill=page.getByRole('button',{name:ua?'ЗАПОВНИТИ ПРИКЛАД':'VYPLNIT VZOR',exact:true});await fill.click()
   assert.equal(await page.locator('tr[data-work-id]').count(),12);assert.match(await page.locator('.estimate-tax-summary output').innerText(),/162[\s\u00a0\u202f]?105/)
   const costs=page.locator('.estimate-cost-inputs');assert.match(await costs.innerText(),/45[\s\u00a0\u202f]?000/);assert.match(await costs.innerText(),/90[\s\u00a0\u202f]?000/);assert.match(await costs.innerText(),/5[\s\u00a0\u202f]?000/);assert.match(await costs.innerText(),/10[\s\u00a0\u202f]?000/)
   const block=page.locator('.estimate-price-margin');assert.equal(await block.locator('input[inputmode=decimal]').inputValue(),'250000');await block.getByRole('button',{name:ua?'РОЗРАХУВАТИ':'VYPOČÍTAT'}).click()
   for(const value of ['150 000,00','100 000,00','40,00 %','187 500,00','200 000,00']) assert.ok((await block.innerText()).replace(/\u202f/g,'\u00a0').includes(value),value)
   await costs.locator('.cost-section-toggle').first().click(); await costs.locator('[data-sample-cost]').first().locator('input').nth(2).fill('7000')
   await fill.click();assert.equal(await page.locator('tr[data-work-id]').count(),12);assert.equal(await costs.locator('[data-sample-cost]').count(),11);assert.equal(await costs.locator('[data-sample-cost]').first().locator('input').nth(2).inputValue(),'7000')
   assert.equal(await page.evaluate(()=>!!window.saved),false);await page.locator('.estimate-disclosure-header .save-state').click();await page.waitForFunction(()=>window.saved?.revision===3)
   const saved=await page.evaluate(()=>window.saved.document);assert.equal(saved.rows.materials.length,4);assert.equal(saved.rows.labor.length,3);assert.equal(saved.rows.transport.length,2);assert.equal(saved.rows.other.length,2)
   assert.equal(saved.rows.materials.every(r=>r.purchaser==='contractor'),true);assert.equal(saved.rows.materials[0].rate,'7000');assert.equal(saved.contractPrice,'250000');assert.equal(saved.rows.work.find(r=>r.stableId==='row:1da2ee84-42e0-4105-ba7c-efc9b99c1a6f').description,'uklid stavby'); assert.equal(saved.rows.work.find(r=>r.stableId==='row:1da2ee84-42e0-4105-ba7c-efc9b99c1a6f').testGroup,undefined)
   await page.reload();await fill.click();assert.equal(await costs.locator('[data-sample-cost]').count(),11);await costs.locator('.cost-section-toggle').first().click();assert.equal(await costs.locator('[data-sample-cost]').first().locator('input').nth(2).inputValue(),'7000');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
   await page.screenshot({path:`/tmp/renovation_ux08_${lang}_${width}.png`,fullPage:true});await page.close()
  }
  const ordinary=await browser.newPage();await ordinary.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html`);assert.equal(await ordinary.getByRole('button',{name:'ЗАПОВНИТИ ПРИКЛАД',exact:true}).count(),0);assert.equal(await ordinary.evaluate(()=>!!window.saved),false);await ordinary.close()
 } finally {await browser?.close();await server.close()}
})
