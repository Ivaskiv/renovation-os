import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('estimate analysis uses saved revision, reports errors and renders row references', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440,390]) for (const lang of ['ua','cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(5000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/ai-copilot-ui01.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   if (!ua) await page.getByRole('button', { name: 'CZ', exact: true }).click()
   const button = page.getByRole('button', { name: ua ? 'Аналіз кошторису' : 'Analýza rozpočtu', exact: true }); await button.waitFor(); await page.evaluate(() => sessionStorage.setItem('failAnalysis','yes')); await button.click()
   const panel = page.getByRole('dialog',{ name: 'RENOVATION AI' }); await panel.getByRole('alert').waitFor(); await panel.getByRole('button',{name: ua ? 'Спробувати ще раз' : 'Zkusit znovu'}).click(); await panel.getByRole('heading', { name: ua ? 'Головна проблема' : 'Hlavní problém' }).waitFor()
   assert.doesNotMatch(await panel.innerText(), /Summary|Missing|Work/)
   const financial = panel.getByRole('region',{name: ua ? 'Фінансовий підсумок' : 'Finanční souhrn'}); assert.match(await financial.innerText(), /200,00/); assert.match(await financial.innerText(), /1\s*000,00/); assert.match(await financial.innerText(), /800,00/); assert.match(await financial.innerText(), ua ? /Це не прибуток/ : /Nejde o zisk/); assert.match(await panel.innerText(), ua ? /договірна ціна/ : /smluvní cena/); assert.match(await panel.innerText(), ua ? /матеріальні витрати/ : /náklady na materiál/); assert.doesNotMatch(await panel.innerText(), /Нічого не виявлено|Nic nebylo zjištěno/)
   assert.deepEqual(JSON.parse(await page.evaluate(() => sessionStorage.getItem('analysisBody'))), { projectId: '11111111-1111-4111-8111-111111111111', locale: lang })
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
   await panel.getByRole('button',{name:ua?'Вказати договірну ціну':'Zadat smluvní cenu'}).click()
   await page.waitForFunction(() => document.activeElement === document.querySelector('.estimate-price-margin input[inputmode=decimal]'))
   assert.equal(await page.locator('.estimate-financial-settings').evaluate(el => el.open), true)
    await page.locator('.estimate-price-margin input[inputmode=decimal]').fill('1234'); await button.click()
   assert.match(await panel.innerText(), ua ? /Є незбережені зміни/ : /Máte neuložené změny/)
   await page.close()
  }
  for (const scenario of ['materials', 'review', 'transport', 'reserve', 'complete']) for (const lang of ['ua','cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width: 390, height: 900 } }); page.setDefaultTimeout(5000)
   await page.addInitScript(scenario => sessionStorage.setItem('scenario', scenario), scenario)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/ai-copilot-ui01.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   if (!ua) await page.getByRole('button', { name:'CZ', exact:true }).click()
   await page.getByRole('button', { name: ua ? 'Аналіз кошторису' : 'Analýza rozpočtu', exact: true }).click()
   const panel = page.getByRole('dialog', { name:'RENOVATION AI' })
   if (scenario === 'complete') {
    assert.match(await panel.innerText(), /1\s*000,00/)
    await panel.getByRole('button', { name: ua ? 'Перевірити роботу' : 'Zkontrolovat práci' }).click()
    const edit = page.getByRole('dialog', { name: ua ? 'Робота' : 'Práce' }); await edit.waitFor(); assert.equal(await edit.locator('input').first().inputValue(), 'Work')
   } else if (scenario === 'materials') {
    await panel.getByRole('button', { name: ua ? 'Уточнити: матеріальні витрати та платники' : 'Doplnit: náklady na materiál a plátci' }).click()
    const edit = page.getByRole('dialog', { name: ua ? 'Матеріали' : 'Materiál' }); await edit.waitFor(); assert.equal(await edit.getByLabel(ua ? 'Хто оплачує матеріали' : 'Kdo platí materiál').inputValue(), ''); assert.equal(await edit.locator('select').evaluate(el => el === document.activeElement), true)
   } else if (scenario === 'review') {
    await panel.getByRole('button', { name: ua ? 'Уточнити: перевірка можливого дублювання матеріалів' : 'Doplnit: kontrola možných duplicit materiálu' }).click()
    const confirm = page.getByRole('button', { name: ua ? 'Підтверджую: дублювання немає' : 'Potvrzuji: bez duplicit' }); assert.equal(await confirm.evaluate(el => el === document.activeElement), true)
   } else if (scenario === 'transport') {
    assert.match(await panel.innerText(), ua ? /Уточнити: транспортні витрати/ : /Doplnit: náklady na dopravu/)
    await panel.getByRole('button', { name: ua ? 'Уточнити: транспортні витрати' : 'Doplnit: náklady na dopravu' }).click()
    await page.waitForFunction(() => document.activeElement === document.querySelector('.estimate-cost-inputs [id$="-transport"] > button'))
   } else {
    await panel.getByRole('button', { name: ua ? 'Уточнити: резерв' : 'Doplnit: rezerva' }).click()
    const edit = page.getByRole('dialog', { name: ua ? 'Прогноз витрат' : 'Prognóza nákladů' }); await edit.waitFor(); assert.equal(await edit.locator('[data-forecast-key="reserve"]').evaluate(el => el === document.activeElement), true)
   }
   assert.equal(await page.evaluate(() => sessionStorage.getItem('calls')), null)
   await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
