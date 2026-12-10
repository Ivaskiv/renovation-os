import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('margin simulator reacts to selections and contract price', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-cost.html`)
    const card = page.locator('.estimate-price-margin')
    await page.getByLabel('Договірна ціна, Kč').fill('1000')
    await card.getByRole('button', { name: 'РОЗРАХУВАТИ' }).click()
    for (const [target, cost] of [['15','850,00'], ['20','800,00'], ['25','750,00'], ['30','700,00']]) {
      await card.getByRole('radio', { name: `${target} %` }).check()
      assert.match(await card.innerText(), new RegExp(`Максимальні витрати: ${cost}`))
    }
    await page.getByLabel('Договірна ціна, Kč').fill('')
    assert.doesNotMatch(await card.innerText(), /Немає даних/)
    assert.match(await card.innerText(), /Вкажіть договірну ціну та заповніть прогноз витрат/)
    const help = card.getByRole('button', { name: 'Що таке маржа?' })
    await help.focus(); await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Що таке маржа?' })
    assert.equal(await dialog.isVisible(), true)
    await page.keyboard.press('Escape')
    assert.equal(await dialog.count(), 0)
    await help.click(); await dialog.getByRole('button', { name: 'Закрити' }).click()
    assert.equal(await dialog.count(), 0)
  } finally { await browser?.close(); await server.close() }
})

test('forecast stays distinct from target and workspace tabs retain unsaved edits in both languages', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage()
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/fanda-ui03.html?lang=${lang}`)
      const card = page.locator('.estimate-price-margin')
      await card.getByRole('button', { name: lang === 'ua' ? 'РОЗРАХУВАТИ' : 'VYPOČÍTAT' }).click()
      await card.getByRole('radio', { name: '15 %' }).check()
      const text = await card.innerText()
      assert.match(text, lang === 'ua' ? /Очікуваний прибуток: 500,00/ : /Očekávaný zisk: 500,00/)
      assert.match(text, /50,00 %/)
      assert.match(text, /850,00/)
      const price = page.getByLabel(lang === 'ua' ? 'Договірна ціна, Kč' : 'Smluvní cena, Kč')
      await price.fill('2000')
      const nav = page.getByRole('navigation', { name: lang === 'ua' ? 'Навігація об’єкта' : 'Navigace stavby' })
      await page.locator('.object-stage-rail').getByRole('button', { name: lang === 'ua' ? 'Фактури та оплати' : 'Faktury a platby', exact: true }).click()
      await nav.locator('summary').click()
      for (const tab of lang === 'ua' ? ['Зведення', 'Графік', 'Гроші та ризики'] : ['Přehled', 'Harmonogram', 'Peníze a rizika']) await nav.getByRole('button', { name: tab, exact: true }).click()
      await page.locator('.object-stage-rail').getByRole('button', { name: lang === 'ua' ? 'Кошторис' : 'Rozpočet', exact: true }).click()
      assert.equal(await price.inputValue(), '2000')
      assert.match(await card.innerText(), /1\s*500,00/)
      assert.equal(await card.getByRole('radio', { name: '15 %' }).isChecked(), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
