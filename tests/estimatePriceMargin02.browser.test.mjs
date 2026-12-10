import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('contract price and margin use the saved draft and canonical forecast', {skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME}, async () => {
  const {chromium} = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'spa'}); let browser
  try {
    await server.listen(); browser = await chromium.launch({executablePath:process.env.RENOVATION_CHROME,headless:true})
    for (const width of [1440,390]) for (const lang of ['ua','cz']) {
      const ua = lang === 'ua', page = await browser.newPage({viewport:{width,height:900}}); page.setDefaultTimeout(4000)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=${lang}`)
      await page.locator('.estimate-financial-settings > summary').click(); const card = page.locator('.estimate-price-margin'); await card.waitFor()
      assert.equal(await card.count(),1); assert.equal(await page.getByLabel(ua ? 'Договірна ціна, Kč' : 'Smluvní cena, Kč').count(),1)
      assert.equal(await card.evaluate(el => !!(el.compareDocumentPosition(document.querySelector('.estimate-sheet')) & Node.DOCUMENT_POSITION_PRECEDING)),true)
      const price=card.getByLabel(ua ? 'Договірна ціна, Kč' : 'Smluvní cena, Kč'); assert.equal(await price.inputValue(),'1000')
      await card.getByRole('button',{name:ua?'РОЗРАХУВАТИ':'VYPOČÍTAT'}).click()
      assert.match(await card.innerText(),/500,00/); assert.match(await card.innerText(),/50,00 %/); assert.match(await card.innerText(),/666,67/)
      for(const [target, max, min] of [['15','850,00','588,24'],['20','800,00','625,00'],['25','750,00','666,67'],['30','700,00','714,29']]) {
        await card.getByRole('radio',{name:`${target} %`}).check(); const text=await card.innerText(); assert.ok(text.includes(max)); assert.ok(text.includes(min))
      }
      await price.fill('600'); assert.match(await card.innerText(),/100,00/); assert.match(await card.innerText(),/16,67 %/); assert.match(await card.innerText(),ua?/Не досягнуто/:/Nesplněno/)
      await price.fill('0'); assert.doesNotMatch(await card.innerText(),/NaN|Infinity/); assert.match(await card.innerText(),ua?/більше нуля/:/větší než nula/)
      await price.fill('1000'); await page.locator('.estimate-cost-inputs').getByRole('button',{name:ua?'Редагувати витрати':'Upravit náklady'}).click()
      const dialog=page.getByRole('dialog',{name:ua?'Прогноз витрат':'Prognóza nákladů'}); await dialog.getByLabel(ua?'Обладнання, Kč':'Vybavení, Kč').fill('100'); await dialog.getByRole('button',{name:ua?'ЗАСТОСУВАТИ':'POUŽÍT'}).click()
      assert.match(await card.innerText(),/600,00/); assert.match(await card.innerText(),/40,00 %/)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
      await page.screenshot({path:`/tmp/renovation_price02_${lang}_${width}.png`,fullPage:true}); await page.close()
    }
    const page=await browser.newPage(); await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-cost.html`)
    await page.locator('.estimate-financial-settings > summary').click(); const card=page.locator('.estimate-price-margin'); await card.getByRole('button',{name:'РОЗРАХУВАТИ'}).click(); assert.match(await card.innerText(),/вкажіть/i); assert.doesNotMatch(await card.innerText(),/NaN|Infinity/); assert.equal(await page.evaluate(()=>!!window.saved),false)
    await card.getByLabel('Договірна ціна, Kč').fill('1000'); assert.equal(await page.evaluate(()=>!!window.saved),false)
    await page.getByRole('button',{name:'ЗБЕРЕГТИ',exact:true}).click(); await page.waitForFunction(()=>!!window.saved); assert.equal(await page.evaluate(()=>window.saved.p_expected_revision),0); assert.equal(await page.evaluate(()=>window.saved.p_document.contractPrice),'1000')
    await page.close()
    const localePage=await browser.newPage(); await localePage.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-sheet01.html?switchLocale`); await localePage.locator('.estimate-financial-settings > summary').click(); const localeCard=localePage.locator('.estimate-price-margin'); await localeCard.getByRole('radio',{name:'15 %'}).check(); await localePage.getByRole('button',{name:'Switch language'}).click(); assert.equal(await localeCard.getByRole('radio',{name:'15 %'}).isChecked(),true); await localePage.close()
  } finally {await browser?.close(); await server.close()}
})
