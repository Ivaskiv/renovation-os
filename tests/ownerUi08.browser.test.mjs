import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('project workspace keeps one preparation control and compact navigation', {skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME}, async () => {
 const {chromium}=await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href); const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'}); let browser
 try { await server.listen();browser=await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
  for(const width of [1440,390]) for(const lang of ['ua','cz']) {const ua=lang==='ua',page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4500);const errors=[];page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text())})
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   if(!ua)await page.getByRole('button',{name:'CZ',exact:true}).click()
   const prep=page.locator('.fanda-project-header details.owner-preparation');await prep.waitFor();assert.equal(await page.locator('details.owner-preparation').count(),1);assert.equal(await prep.getAttribute('open'),null)
   const nav=page.locator('.workspace-navigation');assert.equal(await nav.locator('.workspace-project-tabs,.owner-stages').count(),0)
   await prep.locator('summary').click();const helps=prep.locator('.wizard-help');assert.equal(await helps.count(),7);assert.equal(await helps.locator('img').count(),0)
   await prep.locator('summary').click();const menu=nav.locator('details');assert.equal(await menu.count(),1);await menu.locator('summary').click()
   for(const label of (ua?['Зведення','Графік','Гроші та ризики']:['Přehled','Harmonogram','Peníze a rizika']))assert.equal(await menu.getByRole('button',{name:label,exact:true}).count(),1)
   const rail=page.locator('.object-stage-rail')
   await rail.getByRole('button',{name:ua?'Фактури та оплати':'Faktury a platby'}).click();assert.match(page.url(),/tab=invoice/);assert.equal(await prep.isVisible(),true);assert.equal(await page.locator('details.owner-preparation').count(),1)
   await rail.getByRole('button',{name:ua?'Кошторис':'Rozpočet'}).click();assert.match(page.url(),/tab=estimate/)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true); assert.equal(errors.filter(x=>x.includes('same key')).length,0)
   assert.equal(await page.locator('.projects-view-header').isVisible(),false);assert.equal(await page.locator('.project-lifecycle-tabs').isVisible(),false);await page.screenshot({path:`/tmp/renovation_ownerui08_${lang}_${width}.png`,fullPage:true});await page.close()
  }
  const switchPage=await browser.newPage();switchPage.on('dialog',dialog=>dialog.accept());await switchPage.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`);await switchPage.locator('.fanda-project-header').getByRole('button',{name:'Об’єкти'}).click();const second=switchPage.locator('.saved-project-list .unified-project-card').filter({hasText:'Second project'});await second.getByRole('button',{name:'Відкрити STAVBA'}).click();await switchPage.locator('.fanda-project-header h1',{hasText:'Second project'}).waitFor();assert.match(switchPage.url(),/22222222-2222-4222-8222-222222222222/);await switchPage.close()

 } finally {await browser?.close();await server.close()}
})
