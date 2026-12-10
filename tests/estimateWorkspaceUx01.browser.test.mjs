import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('workspace uses available width, explains missing finance, and preserves editing and guard', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440,1280,1024,390]) for (const lang of ['ua','cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(8000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-save-ux09.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   const rail = page.locator('.object-stage-rail'); await rail.waitFor(); if (!ua) await page.getByRole('button',{name:'CZ',exact:true}).click()
   const layout=page.locator('.project-workspace-layout'),main=page.locator('.project-workspace-main'),checks=page.locator('.owner-preparation')
   assert.equal(await checks.evaluate(el=>el.open),false)
   if(width>=1000){const [l,m]=await Promise.all([layout.boundingBox(),main.boundingBox()]);assert.ok(m.width >= l.width - 1);const scroll=page.locator('.estimate-sheet-scroll');const sizes=await scroll.evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}));assert.ok(sizes.scroll <= sizes.client+1, `viewport ${width}: ${JSON.stringify(sizes)}`);const widths=await scroll.evaluate(el=>({table:el.querySelector('table').getBoundingClientRect().width, name:el.querySelector('thead th').getBoundingClientRect().width}));assert.ok(widths.name >= widths.table*.25, `viewport ${width}: ${JSON.stringify(widths)}`)}
   assert.equal(await page.locator('.brief-editor .brief-toggle').getAttribute('aria-expanded'),'false');assert.equal(await page.locator('.estimate-sheet').isVisible(),true);assert.equal(await rail.count(),1)
   const summary=page.locator('.estimate-owner-summary');assert.match(await summary.innerText(),ua?/Прогноз прибутку/:/Odhadovaný zisk/);assert.match(await summary.innerText(),ua?/Для прогнозу уточніть витрати/:/Pro prognózu doplňte náklady/)
   await summary.locator('.estimate-summary-missing').getByRole('button',{name:ua?'Редагувати витрати':'Upravit náklady'}).click(); const forecast=page.locator('dialog.forecast-dialog');await forecast.waitFor();await page.keyboard.press('Escape')
   await checks.locator('summary').click();assert.equal(await checks.locator('.wizard-help').count(),7);await checks.locator('summary').click()
   await page.locator('.estimate-group-toggle').first().click();const input=page.locator('.estimate-sheet tr[data-work-id] input').nth(1);await input.fill('123')
   await rail.getByRole('button',{name:ua?'Фактури та оплати':'Faktury a platby'}).click();const dialog=page.getByRole('dialog');await dialog.waitFor();await dialog.getByRole('button',{name:ua?'Залишитися':'Zůstat'}).click();assert.equal(await input.inputValue(),'123')
   await page.locator('.workspace-sticky-bar .save-state--dirty').click();await page.locator('.workspace-sticky-bar .save-state--saved').waitFor();assert.equal(await input.inputValue(),'123')
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
