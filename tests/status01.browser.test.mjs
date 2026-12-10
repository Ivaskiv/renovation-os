import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('project lifecycle groups and draft presentation remain correct in UA and CZ', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ plugins: [{ name: 'status01-fixture', enforce: 'pre', transform(code, id) {
    if (!id.endsWith('/tests/fixtures/layout02.tsx')) return null
    return code.replace("[project, { ...project, id: '22222222-2222-4222-8222-222222222222', name: 'Second project' }]", "[project, { ...project, id: '22222222-2222-4222-8222-222222222222', name: 'Active project', state: 'ACTIVE' }, { ...project, id: '33333333-3333-4333-8333-333333333333', name: 'Completed project', state: 'COMPLETED' }, { ...project, id: '44444444-4444-4444-8444-444444444444', name: 'Archived project', archived_at: '2026-01-01' }]")
  } }], server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html#projects`)
      if (lang === 'cz') await page.getByRole('button', { name: 'CZ', exact: true }).click()
      const tabs = page.locator('.project-lifecycle-tabs')
      const group = lang === 'ua' ? "АКТИВНІ ОБ'ЄКТИ" : 'AKTIVNÍ STAVBY'
      await tabs.getByRole('button', { name: group, exact: true }).waitFor()
      const names = async () => await page.locator('.saved-project-list article h2').allTextContents()
      await page.getByRole('heading', { name: 'FANDA SVITINSKYJ' }).waitFor()
      assert.deepEqual(await names(), ['FANDA SVITINSKYJ', 'Active project'])
      await tabs.getByRole('button', { name: lang === 'ua' ? 'ЗАВЕРШЕНІ' : 'DOKONČENÉ' }).click()
      assert.deepEqual(await names(), ['Completed project'])
      await tabs.getByRole('button', { name: lang === 'ua' ? 'АРХІВ' : 'ARCHIV', exact: true }).click()
      assert.deepEqual(await names(), ['Archived project'])
      await tabs.getByRole('button', { name: group, exact: true }).click()
      await page.locator('article', { has: page.getByRole('heading', { name: 'FANDA SVITINSKYJ' }) }).getByRole('button', { name: lang === 'ua' ? 'Відкрити STAVBA' : 'Otevřít STAVBU' }).click()
      // OBJECT-PARITY-01: the object screen replaces the old header; delete lives in the ⋯ menu, back link replaces the breadcrumb.
      await page.locator('.object-screen').waitFor()
      assert.equal(await page.locator('.fanda-project-status').count(), 0)
      await page.getByRole('button', { name: 'Інші дії' }).click()
      assert.equal(await page.getByRole('menuitem', { name: /Видалити об/ }).isDisabled(), false)
      await page.keyboard.press('Escape')
      assert.equal(await page.getByRole('button', { name: "← Об'єкти" }).count(), 1)
      assert.match(page.url(), /project=11111111-1111-4111-8111-111111111111/)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
