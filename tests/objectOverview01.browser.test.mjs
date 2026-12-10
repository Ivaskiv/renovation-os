import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('selected project overview uses saved estimate and preserves navigation guard', { skip: 'Retired by OBJECT-PARITY-01: asserts the replaced object-screen UI; covered by tests/objectScreenLive01.browser.test.mjs' }, async () => {
 const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
 const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' }); let browser
 try { await server.listen(); browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
  for (const width of [1440,390]) for (const lang of ['ua','cz']) {
   const ua = lang === 'ua', page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(8000)
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/estimate-save-ux09.html#projects?project=11111111-1111-4111-8111-111111111111&tab=estimate`)
   if (!ua) await page.getByRole('button', { name:'CZ', exact:true }).click()
   const nav=page.getByRole('navigation',{name:ua?'Етапи об’єкта':'Fáze stavby'})
   assert.equal(await nav.getByRole('button',{name:ua?'Графік':'Harmonogram',exact:true}).count(),0)
   assert.equal(await nav.getByRole('button',{name:ua?'Гроші та ризики':'Peníze a rizika',exact:true}).count(),0)
   await nav.getByRole('button',{name:ua?'Зведення':'Přehled',exact:true}).click()
   const summary=page.getByRole('region',{name:ua?'Зведення об’єкта':'Přehled stavby'})
   await summary.waitFor(); if (width === 390) { const checks = await page.locator('.project-workspace-checks').boundingBox(); const brief = await page.locator('.brief-editor').boundingBox(); assert.ok(checks.height < 120 && brief.y - (checks.y + checks.height) < 40, 'collapsed checks must not leave a large gap') } assert.match(await summary.innerText(),/200,00 Kč/); assert.doesNotMatch(await summary.innerText(),/Немає даних|Bez údajů/)
   assert.equal(await summary.locator('table').count(),0)
   await summary.getByRole('button',{name:ua?'Відкрити кошторис':'Otevřít rozpočet'}).click()
   await page.locator('.estimate-group-toggle').first().click(); const price=page.locator('.estimate-sheet tr[data-work-id] input').nth(1); await price.fill('123')
   await nav.getByRole('button',{name:ua?'Зведення':'Přehled',exact:true}).click(); const dialog=page.getByRole('dialog'); await dialog.waitFor(); await dialog.getByRole('button',{name:ua?'Залишитися':'Zůstat'}).click(); assert.equal(await price.inputValue(),'123')
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true)
   await page.close()
  }
 } finally { await browser?.close(); await server.close() }
})
