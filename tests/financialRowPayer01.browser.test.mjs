import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('work detail excludes client-paid material', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const lang of ['ua','cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
   await page.addInitScript(() => { const row={id:1,stableId:'work:1',description:'Work',quantity:'2',unit:'m2',rate:'100',purchaser:'',materialPayer:'client',costs:{materials:'100',delivery:'10',labor:'20',other:'30'}}; const rowCost=(id,name,rate,purchaser='')=>({id,description:name,quantity:'1',unit:'ks',rate,purchaser}); const document={version:1,source:null,contractPrice:'1000',costForecast:{equipment:'0',subcontracting:'0',overhead:'0',reserve:'0'},rows:{work:[row],labor:[rowCost(2,'Labor','0')],materials:[rowCost(3,'Extra','0','contractor')],transport:[rowCost(4,'Transport','0')],other:[rowCost(5,'Other','0')]}}; sessionStorage.setItem('cost01-estimate',JSON.stringify({revision:1,document})) })
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-cost01.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   if (!ua) await page.getByRole('button',{name:'CZ',exact:true}).click()
   await page.getByRole('button',{name:ua?'Розгорнути всі':'Rozbalit vše'}).click();await page.locator('.estimate-row-edit').first().click()
   const detail=page.locator('.selected-work-cost'); await detail.waitFor(); const row=label=>detail.locator('dl > div').filter({has:page.getByText(label,{exact:true})})
   assert.match(await row(ua?'Собівартість':'Náklady').innerText(),/60,00/); assert.match(await row(ua?'Орієнтовний прибуток':'Odhadovaný zisk').innerText(),/140,00/)
   await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
