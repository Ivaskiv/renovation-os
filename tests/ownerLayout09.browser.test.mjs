import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {pathToFileURL} from 'node:url'

test('workspace sections align and preparation grid adapts', {skip:!process.env.RENOVATION_PLAYWRIGHT||!process.env.RENOVATION_CHROME},async()=>{
 const {chromium}=await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href);const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'});let browser
 try {await server.listen();browser=await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
  for(const width of [1440,768,390])for(const lang of ['ua','cz']){const ua=lang==='ua',page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`);if(!ua)await page.getByRole('button',{name:'CZ',exact:true}).click()
   const prep=page.locator('details.owner-preparation'),brief=page.locator('.brief-editor'),calc=page.locator('.calculator');await prep.locator('summary').click();const wizard=prep.locator('.fanda-wizard');await wizard.waitFor()
   const boxes=await Promise.all([wizard.boundingBox(),brief.boundingBox(),calc.boundingBox()]);for(const box of boxes.slice(1)){assert.ok(Math.abs(box.x-boxes[0].x)<=1,`left ${width}: ${JSON.stringify(boxes)}`);assert.ok(Math.abs(box.x+box.width-boxes[0].x-boxes[0].width)<=1,`right ${width}: ${JSON.stringify(boxes)}`)}
   const cards=await wizard.locator('ol li').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth}}));assert.equal(cards.length,7);assert.ok(cards.every(c=>Math.abs(c.width-cards[0].width)<1&&Math.abs(c.height-cards[0].height)<1&&c.scrollWidth<=c.clientWidth));assert.equal(new Set(cards.map(c=>c.x)).size,width===390?1:width===768?2:4)
   const before=await brief.boundingBox();await brief.locator('.brief-toggle').click();const after=await brief.boundingBox();assert.equal(before.width,after.width);assert.equal(before.x,after.x)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
   const ai=page.locator('.ai-launcher');const a=await ai.boundingBox();assert.equal(await ai.evaluate(el=>getComputedStyle(el).position),'fixed');assert.ok(Math.abs(width-a.x-a.width-20)<1);assert.ok(Math.abs(900-a.y-a.height-20)<1);const paddings=await Promise.all([wizard,brief,calc].map(el=>el.evaluate(e=>getComputedStyle(e).paddingLeft)));assert.deepEqual(paddings,['20px','20px','20px'])
   const close=page.locator('.fanda-project-actions').getByRole('button',{name:ua?'ЗАКРИТИ КАЛЬКУЛЯТОР':'ZAVŘÍT KALKULAČKU'});assert.equal(await close.isVisible(),true)
   await page.screenshot({path:`/tmp/renovation_layout09_${lang}_${width}.png`,fullPage:true});await page.locator('.fanda-project-actions .delete-project-button').click();const confirm=page.locator('dialog.delete-dialog');assert.equal(await confirm.isVisible(),true);await confirm.getByRole('button',{name:ua?'СКАСУВАТИ':'ZRUŠIT'}).click();assert.equal(await confirm.count(),0);assert.equal(await page.locator('.fanda-project-header').count(),1);await page.locator('.projects-view footer').scrollIntoViewIfNeeded();assert.equal(await page.locator('.projects-view footer').isVisible(),true);assert.ok((await page.locator('.projects-view footer').boundingBox()).x + (await page.locator('.projects-view footer').boundingBox()).width <= (await ai.boundingBox()).x);await page.close()
  }
 }finally{await browser?.close();await server.close()}
})
