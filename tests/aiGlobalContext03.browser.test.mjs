import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('assistant reflects direct routes and navigation without side effects', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    const url = `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html`
    const id = '11111111-1111-4111-8111-111111111111'
    for (const width of [1440, 390]) for (const language of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
      const examples = [
        ['overview', 'на головній|na přehledu'], ['projects', 'оберіть об’єкт|vyberte stavbu'],
        ['shifts', 'бригади|sekci týmu'], ['finance', 'фінансовий огляд|finanční přehled'],
        [`projects?project=${id}&tab=estimate`, 'кроки підготовки|kroky přípravy'],
        [`projects?project=${id}&tab=invoice`, 'фактурі|faktuře'],
        [`projects?project=${id}&tab=overview`, 'зведенні|přehledu'],
        [`projects?project=${id}&tab=schedule`, 'графік об’єкта|harmonogram stavby'],
        [`projects?project=${id}&tab=risks`, 'грошей та ризиків|peněz a rizik'],
        ['projects?project=bad&tab=estimate', 'оберіть об’єкт|vyberte stavbu'],
      ]
      for (const [route, expected] of examples) {
        await page.goto(`${url}?case=${encodeURIComponent(route)}#${route}`)
        if (language === 'cz') await page.getByRole('button', { name: 'CZ', exact: true }).click()
        if (route.includes(id)) await page.locator('.fanda-project-header').first().waitFor()
        const launcher = page.locator('.ai-launcher')
        assert.equal(await launcher.count(), 1)
        assert.equal(await page.locator('.ai-panel').count(), 0)
        await page.waitForLoadState('networkidle')
        let requests = 0
        const count = () => requests++
        page.on('request', count)
        await launcher.focus(); await page.keyboard.press('Enter')
        const panel = page.getByRole('dialog', { name: 'RENOVATION AI' })
        await panel.waitFor()
        assert.match(await panel.innerText(), new RegExp(expected, 'i'))
        assert.equal(await panel.locator('button:disabled').count(), 4)
        const box = await panel.boundingBox()
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 900)
        await page.keyboard.press('Escape')
        assert.equal(await launcher.evaluate(el => document.activeElement === el), true)
        assert.equal(requests, 0)
        page.off('request', count)
      }
      await page.goto(`${url}#overview`)
      if (language === 'cz') await page.getByRole('button', { name: 'CZ', exact: true }).click()
      if (width === 390) await page.locator('.drawer-trigger').click()
      await page.locator('.navigation button').nth(2).click()
      await page.locator('.ai-launcher').click()
      assert.match(await page.getByRole('dialog', { name: 'RENOVATION AI' }).innerText(), /бригади|sekci týmu/i)
      await page.keyboard.press('Escape')
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
