import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('shell navigation exposes crew heading and final content on desktop and mobile', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Set RENOVATION_PLAYWRIGHT and RENOVATION_CHROME' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const viewport of [{ width: 1440, height: 700 }, { width: 390, height: 700 }]) {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout01.html#overview`)
      await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, document.body.scrollHeight) })
      if (viewport.width < 681) await page.getByRole('button', { name: 'Відкрити меню' }).click()
      await page.locator('.navigation').getByRole('button', { name: 'Бригада і графік' }).click()
      await page.waitForTimeout(800)
      const geometry = await page.evaluate(() => {
        const header = document.querySelector('.topbar').getBoundingClientRect()
        const heading = document.querySelector('.crew-hero h1').getBoundingClientRect()
        const last = document.querySelector('.crew-page > details').getBoundingClientRect()
        return { headerBottom: header.bottom, headingTop: heading.top, scrollY: window.scrollY, lastBottom: last.bottom, height: innerHeight }
      })
      assert.ok(geometry.headingTop > Math.max(0, geometry.headerBottom), 'crew heading should be visible below header')
      await page.screenshot({ path: `/tmp/renovation-layout-01-${viewport.width}-top.png` })
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      const bottom = await page.evaluate(() => ({ last: document.querySelector('.crew-page > details').getBoundingClientRect().bottom, height: innerHeight }))
      assert.ok(bottom.last <= bottom.height, 'last crew block should be reachable')
      await page.screenshot({ path: `/tmp/renovation-layout-01-${viewport.width}-bottom.png` })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout01.html#shifts`)
      const direct = await page.evaluate(() => ({ top: document.querySelector('.crew-hero h1').getBoundingClientRect().top, header: document.querySelector('.topbar').getBoundingClientRect().bottom }))
      assert.ok(direct.top > direct.header, 'direct crew route preserves heading spacing')
      for (const section of ['overview', 'projects']) {
        await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout01.html#${section}`)
        const view = page.locator(section === 'overview' ? '.dashboard-home' : '.projects-view')
        await view.waitFor({ state: 'visible' })
        const footer = view.locator('footer')
        assert.equal(await footer.evaluate(el => getComputedStyle(el).position), 'static')
        assert.ok(await footer.evaluate(el => el.getBoundingClientRect().top >= el.parentElement.firstElementChild.getBoundingClientRect().bottom))
      }
      await page.close()
    }
    const shortPage = await browser.newPage({ viewport: { width: 1440, height: 2000 } })
    await shortPage.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout01.html#projects`)
    const shortLayout = await shortPage.locator('.projects-view').evaluate(view => {
      const footer = view.querySelector('footer')
      const previous = footer.previousElementSibling
      return { footerTop: footer.getBoundingClientRect().top, previousBottom: previous.getBoundingClientRect().bottom, footerBottom: footer.getBoundingClientRect().bottom, height: innerHeight, position: getComputedStyle(footer).position }
    })
    assert.equal(shortLayout.position, 'static')
    assert.ok(shortLayout.footerTop >= shortLayout.previousBottom && shortLayout.footerBottom <= shortLayout.height, 'short page footer follows content in the viewport')
    await shortPage.close()
  } finally { await browser?.close(); await server.close() }
})
