import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'

test('project grids preserve readable card width through the real dashboard and project list', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME ? 'Browser dependencies not configured' : false }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 1024, 768, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
      const base = `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/layout02.html`
      for (const [route, list] of [['overview', '.dashboard-project-list'], ['projects', '.saved-project-list']]) {
        await page.goto(`${base}#${route}`)
        await page.reload()
        const card = page.locator(`${list} .unified-project-card`).first()
        await card.waitFor()
        const geometry = await card.evaluate(el => {
          const heading = el.querySelector('h2'), range = document.createRange()
          range.selectNodeContents(heading)
          const rects = [...range.getClientRects()]
          const list = el.parentElement.getBoundingClientRect(), box = el.getBoundingClientRect()
          return { lines: rects.length, width: box.width, listWidth: list.width, heading: heading.textContent, pageWidth: document.documentElement.scrollWidth, viewport: innerWidth, navCount: document.querySelectorAll('.navigation .nav-item').length, footerPosition: getComputedStyle(document.querySelector(`${el.closest('.content').classList.contains('dashboard-home') ? '.dashboard-home' : '.projects-view'} footer`)).position }
        })
        assert.equal(geometry.heading, 'FANDA SVITINSKYJ')
        assert.equal(geometry.lines, 1, `${route} ${width}: project name should fit on one line`)
        assert.ok(geometry.width >= 260, `${route} ${width}: card is too narrow`)
        if (width <= 768) assert.ok(geometry.width >= geometry.listWidth - 1, `${route} ${width}: narrow grid should use available width`)
        assert.ok(geometry.pageWidth <= geometry.viewport, `${route} ${width}: page overflow`)
        assert.equal(geometry.navCount, 8)
        assert.equal(geometry.footerPosition, 'static')
        const contents = await card.evaluate(el => {
          const box = el.getBoundingClientRect()
          const summary = el.querySelector('.project-financial-summary').getBoundingClientRect()
          const buttons = [...el.querySelectorAll('.project-card-action')].map(button => {
            const rect = button.getBoundingClientRect()
            return { width: rect.width, height: rect.height, left: rect.left, right: rect.right }
          })
          return { summaryWidth: summary.width, buttons, left: box.left, right: box.right }
        })
        assert.ok(contents.summaryWidth >= 190, `${route} ${width}: financial metadata is crushed`)
        assert.equal(contents.buttons.length, 3)
        assert.ok(contents.buttons.every(button => button.width >= 44 && button.height >= 44 && button.left >= contents.left && button.right <= contents.right), `${route} ${width}: card actions are clipped`)
        if (route === 'overview' && width === 768) {
          await page.evaluate(() => {
            for (const sheet of document.styleSheets) for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
              const rule = sheet.cssRules[i]
              if (rule.selectorText === '.dashboard-project-list, .saved-project-list' && rule.style.gridTemplateColumns.includes('auto-fit')) sheet.deleteRule(i)
            }
          })
          const broken = await card.evaluate(el => {
            const heading = el.querySelector('h2'), range = document.createRange()
            range.selectNodeContents(heading)
            return { width: el.getBoundingClientRect().width, lines: range.getClientRects().length }
          })
          assert.ok(broken.width < 260 && broken.lines > 1, 'removing the grid fix must reproduce the defect')
          await page.reload()
          await card.waitFor()
        }
        await page.screenshot({ path: `/tmp/renovation-layout-02-cards-${route}-${width}.png`, fullPage: true })
        await card.getByRole('button', { name: 'Відкрити STAVBA' }).click()
        await page.locator('.projects-view:not([hidden]) .fanda-project-header h1', { hasText: 'FANDA SVITINSKYJ' }).waitFor()
        await page.evaluate(() => window.scrollTo(0, 0))
        const detail = await page.locator('.projects-view:not([hidden]) .fanda-project-header').boundingBox()
        const header = await page.locator('.topbar').boundingBox()
        assert.ok(detail.y >= header.y + header.height, 'header must not cover project detail')
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'estimate workspace must not overflow the page')
        await page.locator('.object-stage-rail').getByRole('button', { name: 'Фактури та оплати' }).click()
        const table = page.locator('.invoice-table-wrap')
        await table.waitFor()
        const scrolling = await table.evaluate(el => {
          const before = el.scrollLeft
          el.scrollLeft = el.scrollWidth
          return { overflow: getComputedStyle(el).overflowX, client: el.clientWidth, scroll: el.scrollWidth, moved: el.scrollLeft > before }
        })
        assert.ok(['auto', 'scroll'].includes(scrolling.overflow), 'estimate table owns horizontal scrolling')
        if (scrolling.scroll > scrolling.client) assert.ok(scrolling.moved, 'wide estimate table scrolls locally')
        await page.locator('.projects-view footer').scrollIntoViewIfNeeded()
        assert.ok(await page.locator('.projects-view footer').isVisible())
        await page.screenshot({ path: `/tmp/renovation-layout-02-${route}-${width}.png`, fullPage: true })
      }
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
