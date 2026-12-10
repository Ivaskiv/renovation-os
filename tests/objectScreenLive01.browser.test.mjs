// OBJECT-PARITY-01: behaviour the old object-screen browser tests protected, asserted on the new object screen.
// Replaces the old-structure tests listed in docs/audit/OBJECT-PARITY-01.md (section "Retired tests").
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const skip = !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false
const OBJECT = '11111111-1111-4111-8111-111111111111'
const PARITY = '26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5'

async function withBrowser(run) {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    await run(browser, `http://127.0.0.1:${server.httpServer.address().port}`)
  } finally { await browser?.close(); await server.close() }
}

test('object screen guards unsaved edits on back, browser back and sign out with the real save owner', { skip }, async () => {
  await withBrowser(async (browser, base) => {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(8000)
      const open = async () => { await page.goto(`${base}/tests/fixtures/estimate-save-ux09.html#projects?project=${OBJECT}&tab=estimate`); await page.locator('.object-screen').waitFor() }
      await open()
      const price = page.locator('.object-screen [aria-label="Ціна за одиницю"]').first(), dlg = page.getByRole('dialog')
      const back = page.getByRole('button', { name: "← Об'єкти" })
      const stay = () => dlg.getByRole('button', { name: 'Залишитись', exact: true }), discard = () => dlg.getByRole('button', { name: 'Вийти без збереження' }), saveExit = () => dlg.getByRole('button', { name: 'Зберегти і вийти' })
      assert.equal(await price.inputValue(), '100')
      assert.equal(await page.locator('.launcher').count(), 1, 'one assistant launcher only')
      assert.equal(await page.getByText('РОЗРАХУВАТИ').count(), 0)
      assert.equal(await page.getByText(/RENOVATION AI/i).count(), 0)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal scroll')

      await price.fill('123'); await back.click(); await dlg.waitFor(); assert.equal(await dlg.getByRole('button').count(), 3)
      await stay().click(); assert.equal(await price.inputValue(), '123'); assert.match(page.url(), new RegExp(OBJECT))
      await back.click(); await discard().click(); await page.waitForFunction(() => !document.querySelector('.object-screen')); assert.equal(await page.evaluate(() => sessionStorage.getItem('calls')), null)

      await open(); await price.fill('234'); await back.click(); await saveExit().click()
      await page.waitForFunction(() => !document.querySelector('.object-screen')); assert.equal(await page.evaluate(() => sessionStorage.getItem('calls')), '1')

      await open(); await price.fill('345'); await page.evaluate(() => sessionStorage.setItem('mode', 'error'))
      await back.click(); await saveExit().click(); await dlg.getByRole('alert').waitFor(); assert.equal(await price.inputValue(), '345'); await stay().click()
      await page.evaluate(() => sessionStorage.setItem('mode', 'conflict'))
      await back.click(); await saveExit().click(); await dlg.getByRole('alert').waitFor(); assert.equal(await saveExit().isDisabled(), true); await stay().click(); assert.equal(await price.inputValue(), '345')
      await page.evaluate(() => sessionStorage.removeItem('mode'))

      await page.goBack(); await dlg.waitFor(); await stay().click(); assert.equal(await price.inputValue(), '345'); assert.match(page.url(), new RegExp(OBJECT))

      const signOut = page.getByRole('button', { name: 'ВИЙТИ', exact: true })
      await page.evaluate(() => window.scrollTo(0, 0)); await page.locator('.profile-menu summary').click(); await signOut.focus(); await signOut.press('Enter')
      await dlg.waitFor(); await stay().click(); assert.equal(await page.evaluate(() => document.body.dataset.signedOut), undefined); assert.equal(await price.inputValue(), '345')
      if (!await page.locator('.profile-menu').evaluate(el => el.open)) await page.locator('.profile-menu summary').click()
      await signOut.focus(); await signOut.press('Enter'); await discard().click(); await page.waitForFunction(() => document.body.dataset.signedOut === 'yes')
      await page.evaluate(() => sessionStorage.clear()); await page.close()
    }
  })
})

test('object screen saves the material payer, gates deletion and closes overlays with Esc', { skip }, async () => {
  await withBrowser(async (browser, base) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.setDefaultTimeout(8000)
    await page.goto(`${base}/tests/fixtures/object-parity01.html#projects?project=${PARITY}&tab=estimate`); await page.locator('.object-screen').waitFor()
    const saved = page.locator('.object-screen').getByText('Збережено', { exact: true }).first(); await saved.waitFor()

    const payer = page.locator('.object-screen select[aria-label="Хто платить за матеріали"]').first()
    await payer.selectOption('customer'); await page.locator('.object-screen').getByText('Незбережені зміни', { exact: true }).first().waitFor()
    await page.getByRole('button', { name: 'Зберегти', exact: true }).first().click(); await saved.waitFor()
    const doc = await page.evaluate(() => window.saves.filter(s => s.name === 'save_project_working_estimate').at(-1).params.p_document)
    const first = doc.rows.work.find(r => r.kind === 'item' && r.costs?.materials === '1200')
    assert.equal(first.materialPayer, 'client', 'payer persisted in the existing WorkingEstimate field')
    const chat = async q => { await page.locator('#chat-in').fill(q); await page.locator('#chat-in').press('Enter') }
    await page.locator('.launcher').click(); await page.locator('.drawer').waitFor()
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.drawer'))
    await page.locator('.launcher').click(); await page.locator('.drawer').waitFor()
    await chat('Чи вкладаємось у бюджет?'); await page.locator('.drawer .cm.ai').getByText(/вкладаємось/).first().waitFor()
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.drawer'))

    await page.getByRole('button', { name: 'Інші дії' }).click(); await page.getByRole('menuitem', { name: /Видалити об/ }).click()
    const confirm = page.getByRole('dialog').getByRole('button', { name: 'Видалити назавжди' })
    assert.equal(await confirm.isDisabled(), true)
    await page.locator('#f-del').fill('Тестова'); assert.equal(await confirm.isDisabled(), true)
    await page.locator('#f-del').fill('Тестова ставба'); assert.equal(await confirm.isDisabled(), false)
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('#f-del'))
    await page.close()
  })
})
