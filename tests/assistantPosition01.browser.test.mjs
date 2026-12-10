import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {pathToFileURL} from 'node:url'

test('assistant remains fixed and does not cover project controls', {skip:!process.env.RENOVATION_PLAYWRIGHT||!process.env.RENOVATION_CHROME},async()=>{
 const {chromium}=await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href);const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'});let browser
 try{await server.listen();browser=await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
  for(const width of [1440,768,390])for(const lang of ['ua','cz']){const ua=lang==='ua',page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(5000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/assistant-position01.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`);if(!ua)await page.getByRole('button',{name:'CZ',exact:true}).click();await page.locator('.brief-fields input').first().fill('Edited contact');await page.locator('.estimate-price-margin input[inputmode=decimal]').fill('1200');assert.equal(await page.locator('button.save-state--dirty').count(),2)
   const launcher=page.locator('.ai-launcher');assert.equal(await launcher.count(),1);assert.equal(await page.locator('.topbar .ai-launcher,.mobile-header .ai-launcher').count(),0)
   const bounds=await launcher.boundingBox();assert.equal(await launcher.evaluate(el=>getComputedStyle(el).position),'fixed');assert.ok(Math.abs(width-(bounds.x+bounds.width)-20)<1);assert.ok(Math.abs(900-(bounds.y+bounds.height)-20)<1)
   const clashes=await page.evaluate(async()=>{document.documentElement.style.scrollBehavior='auto';const hit=[];const max=document.documentElement.scrollHeight-innerHeight;for(let y=0;y<=max+200;y+=180){window.scrollTo(0,Math.min(y,max));await new Promise(r=>requestAnimationFrame(r));const a=document.querySelector('.ai-launcher').getBoundingClientRect();for(const el of document.querySelectorAll('.projects-view input,.projects-view textarea,.projects-view select,.projects-view button')){const s=getComputedStyle(el),r=el.getBoundingClientRect();if(!r.width||!r.height||s.visibility==='hidden'||r.bottom<=0||r.top>=innerHeight)continue;let left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement){const ps=getComputedStyle(p);if(/auto|scroll|hidden|clip/.test(ps.overflowX)){const pr=p.getBoundingClientRect();left=Math.max(left,pr.left);right=Math.min(right,pr.right)}if(/auto|scroll|hidden|clip/.test(ps.overflowY)){const pr=p.getBoundingClientRect();top=Math.max(top,pr.top);bottom=Math.min(bottom,pr.bottom)}}if(left<right&&top<bottom&&left<a.right&&right>a.left&&top<a.bottom&&bottom>a.top)hit.push({text:el.getAttribute('aria-label')||el.textContent||el.tagName,y})}}return hit})
   assert.deepEqual(clashes,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
   await launcher.click();const panel=page.getByRole('dialog',{name:'RENOVATION AI'});assert.equal(await panel.isVisible(),true);await panel.getByRole('button',{name:ua?'Закрити':'Zavřít'}).click();assert.equal(await panel.count(),0);assert.equal(await launcher.evaluate(el=>el===document.activeElement),true)
   await page.screenshot({path:`/tmp/renovation_assistant01_${lang}_${width}.png`,fullPage:true});await page.close()
  }
 }finally{await browser?.close();await server.close()}
})

test('launcher does not cover controls in other existing workspaces', {skip:!process.env.RENOVATION_PLAYWRIGHT||!process.env.RENOVATION_CHROME},async()=>{
 const {chromium}=await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href);const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'});let browser
 try{await server.listen();browser=await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
  for(const width of [1440,390])for(const route of ['overview','projects','shifts']){const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#${route}`);await page.waitForLoadState('networkidle')
   const hits=await page.evaluate(async()=>{document.documentElement.style.scrollBehavior='auto';const hit=[];const max=document.documentElement.scrollHeight-innerHeight;for(let y=0;y<=max+200;y+=150){window.scrollTo(0,Math.min(y,max));await new Promise(r=>requestAnimationFrame(r));const a=document.querySelector('.ai-launcher').getBoundingClientRect();for(const el of document.querySelectorAll('.content input,.content textarea,.content select,.content button')){const r=el.getBoundingClientRect();if(r.width&&r.height&&r.bottom>0&&r.top<innerHeight&&r.left<a.right&&r.right>a.left&&r.top<a.bottom&&r.bottom>a.top)hit.push(el.getAttribute('aria-label')||el.textContent)}}return [...new Set(hit)]})
   assert.deepEqual(hits,[],`${route} ${width}`);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.close()
  }
 }finally{await browser?.close();await server.close()}
})
