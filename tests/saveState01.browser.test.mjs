import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('brief and estimate save buttons reflect confirmed persistence in UA/CZ on desktop/mobile', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) for (const module of ['brief', 'estimate']) {
      const ua = lang === 'ua', brief = module === 'brief'
      const page = await browser.newPage({ viewport: { width, height: 800 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/${brief ? 'order02b3' : 'estimate-sheet01'}.html?lang=${lang}`)
      await page.evaluate(() => { localStorage.setItem('delay', '1'); localStorage.setItem('saveStateTest', '1') })
      const button = page.locator('.save-state')
      const input = brief ? page.getByLabel(ua ? 'Контакт клієнта' : 'Kontakt na zákazníka') : page.getByLabel(ua ? 'Кільк. 6' : 'Mn. 6')
      await input.waitFor(); await button.waitFor()
      const state = async (name, text, disabled) => {
        await page.waitForFunction(([name]) => document.querySelector('.save-state')?.classList.contains(`save-state--${name}`), [name])
        assert.equal(await button.innerText(), text)
        assert.equal(await button.evaluate(el => el.tagName), name === 'saved' ? 'SPAN' : 'BUTTON')
        if (name !== 'saved') assert.equal(await button.isDisabled(), disabled)
        assert.equal(await button.locator(name === 'saving' ? '.save-state-spinner' : 'svg').count(), 1)
        assert.equal(await button.evaluate(el => !!el.closest('header')), true)
        const bounds = await button.boundingBox(); assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 1)
      }
      const saved = ua ? 'ЗБЕРЕЖЕНО' : 'ULOŽENO', dirty = ua ? 'ЗБЕРЕГТИ' : 'ULOŽIT', saving = ua ? 'ЗБЕРІГАЄТЬСЯ…' : 'UKLÁDÁ SE…', retry = ua ? 'СПРОБУВАТИ ЩЕ РАЗ' : 'ZKUSIT ZNOVU'
      const calls = () => page.evaluate(brief => brief ? JSON.parse(localStorage.getItem('calls') || '[]').length : Number(localStorage.getItem('estimateCalls') || 0), brief)
      await state('saved', saved, true); assert.equal(await calls(), 0)
      assert.equal(await page.getByText(brief ? (ua ? 'Дані збережено.' : 'Údaje byly uloženy.') : (ua ? 'Збережено.' : 'Uloženo.'), { exact: true }).count(), 0)
      assert.equal(await button.isVisible(), true); assert.equal(await button.locator('svg path[d=\"m5 12 4 4 10-10\"]').count(), 1)
      if (!brief) { await page.getByRole('button', { name: ua ? 'Обрати категорію 5' : 'Vybrat kategorii 5' }).click(); await page.getByLabel(ua ? 'Пошук категорії' : 'Hledat kategorii').fill('Shared'); await state('saved', saved, true); await page.getByRole('button', { name: ua ? 'Обрати категорію 5' : 'Vybrat kategorii 5' }).click() }
      await input.fill(brief ? 'First edit' : '3'); await state('dirty', dirty, false)
      if (!brief) { assert.equal(await page.getByText(ua ? 'Є незбережені зміни' : 'Máte neuložené změny', { exact: true }).count(), 1); assert.equal(await page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented }), true) }
      await button.evaluate(el => { el.click(); el.click() }); await state('saving', saving, true); assert.equal(await calls(), 1)
      await state('saved', saved, true); assert.equal(await calls(), 1)
      if (!brief) { assert.equal(await page.getByText(ua ? 'Зміни збережено' : 'Změny byly uloženy', { exact: true }).isVisible(), true); assert.equal(await page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented }), false) }
      await input.fill(brief ? 'Second edit' : '4'); await state('dirty', dirty, false)
      await page.evaluate(() => localStorage.setItem('mode', 'failure')); await button.click(); await state('error', retry, false)
      assert.equal(await page.getByRole('alert').filter({ hasText: brief ? (ua ? 'Не вдалося зберегти дані' : 'Údaje se nepodařilo uložit') : (ua ? 'Не вдалося зберегти' : 'Uložení se nezdařilo') }).count(), 1)
      assert.equal(await input.inputValue(), brief ? 'Second edit' : '4')
      await page.evaluate(() => localStorage.removeItem('mode')); await button.click(); await state('saved', saved, true); assert.equal(await calls(), 3)
      await input.fill(brief ? 'Conflict edit' : '5'); await page.evaluate(() => localStorage.setItem('mode', 'conflict')); await button.click(); await state('error', retry, true)
      assert.equal(await input.inputValue(), brief ? 'Conflict edit' : '5'); assert.equal(await page.getByRole('alert').count() > 0, true)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
