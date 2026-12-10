import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('forecast modal stages edits, handles missing fields and applies canonical totals', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
  const {chromium}=await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'}); let browser
  try {
    await server.listen(); browser=await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
    for(const width of [1440,390]) for(const lang of ['ua','cz']) {
      const ua=lang==='ua', page=await browser.newPage({viewport:{width,height:900}}); page.setDefaultTimeout(4000)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=${lang}`)
      await page.locator('.estimate-financial-settings > summary').click(); const owner=page.locator('.estimate-price-margin'), open=page.locator('.estimate-edit-costs')
      await open.click(); let dialog=page.getByRole('dialog',{name:ua?'Прогноз витрат':'Prognóza nákladů'})
      const input=dialog.getByLabel(ua?'Обладнання, Kč':'Vybavení, Kč')
      assert.equal(await input.inputValue(),'0'); assert.match(await dialog.innerText(),/500,00/)
      assert.doesNotMatch(await dialog.innerText(),ua?/Очікуваний прибуток|Договірна ціна|Фактичні витрати/:/Očekávaný zisk|Smluvní cena|Skutečné náklady/)
      await input.fill('100'); assert.equal(await dialog.getByRole('button',{name:ua?'РЕДАГУВАТИ КАТЕГОРІЮ':'UPRAVIT KATEGORII'}).isDisabled(),true); assert.match(await dialog.innerText(),/600,00/); await dialog.getByRole('button',{name:ua?'СКАСУВАТИ':'ZRUŠIT'}).click()
      assert.match(await owner.innerText(),/500,00/); await open.click(); dialog=page.getByRole('dialog',{name:ua?'Прогноз витрат':'Prognóza nákladů'})
      assert.equal(await dialog.getByLabel(ua?'Обладнання, Kč':'Vybavení, Kč').inputValue(),'0')
      await dialog.getByLabel(ua?'Обладнання, Kč':'Vybavení, Kč').fill(''); assert.match(await dialog.innerText(),ua?/Обладнання/:/Vybavení/); assert.doesNotMatch(await dialog.locator('.forecast-total').innerText(),/500,00/)
      await dialog.getByLabel(ua?'Обладнання, Kč':'Vybavení, Kč').fill('100'); await dialog.getByRole('button',{name:ua?'ЗАСТОСУВАТИ':'POUŽÍT'}).click()
      assert.match(await owner.innerText(),/600,00/); await open.click(); assert.equal(await dialog.getByLabel(ua?'Обладнання, Kč':'Vybavení, Kč').inputValue(),'100')
      const box=await dialog.boundingBox(); assert.ok(box.x>=0 && box.x+box.width<=width && box.y>=0 && box.y+box.height<=900)
      await page.screenshot({path:`/tmp/renovation_forecast01_${lang}_${width}.png`,fullPage:true}); await page.keyboard.press('Escape'); await open.click(); await dialog.getByRole('button',{name:ua?'РЕДАГУВАТИ КАТЕГОРІЮ':'UPRAVIT KATEGORII'}).click(); assert.equal(await page.locator('.estimate-cost-inputs .calculator-section > div:not([hidden])').count(),1); await page.close()
    }
  } finally {await browser?.close();await server.close()}
})
