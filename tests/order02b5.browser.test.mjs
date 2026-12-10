import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

test('room area editor applies locally and uses revisioned brief save', { skip: !process.env.RENOVATION_PLAYWRIGHT || !process.env.RENOVATION_CHROME }, async () => {
  const { chromium } = await import(pathToFileURL(process.env.RENOVATION_PLAYWRIGHT).href)
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, appType: 'spa' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ executablePath: process.env.RENOVATION_CHROME, headless: true })
    for (const width of [1440, 390]) for (const lang of ['ua', 'cz']) {
      const ua = lang === 'ua'
      const page = await browser.newPage({ viewport: { width, height: 700 } })
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/order02b3.html?lang=${lang}`)
      const area = page.getByLabel(ua ? "Площа об'єкта (м²)" : 'Plocha objektu (m²)')
      const rooms = page.getByLabel(ua ? 'Кількість кімнат' : 'Počet místností')
      const open = page.getByRole('button', { name: ua ? 'КАЛЬКУЛЯТОР ПЛОЩІ' : 'KALKULAČKA PLOCHY' })
      await area.waitFor()
      const group = page.locator('.brief-measurements')
      assert.equal(await group.count(), 1)
      assert.equal(await group.getByLabel(ua ? "Площа об'єкта (м²)" : 'Plocha objektu (m²)').count(), 1)
      assert.equal(await group.getByLabel(ua ? 'Кількість кімнат' : 'Počet místností').count(), 1)
      assert.equal(await group.getByRole('button', { name: ua ? 'КАЛЬКУЛЯТОР ПЛОЩІ' : 'KALKULAČKA PLOCHY' }).count(), 1)
      assert.equal(await group.locator('textarea').count(), 0)
      assert.equal(await page.locator('.brief-fields label', { has: page.locator('textarea') }).getByRole('button', { name: ua ? 'КАЛЬКУЛЯТОР ПЛОЩІ' : 'KALKULAČKA PLOCHY' }).count(), 0)
      const layout = await group.evaluate(el => {
        const [area, rooms, button] = [...el.children].map(child => child.getBoundingClientRect())
        return { area: { top: area.top, left: area.left, right: area.right, bottom: area.bottom }, rooms: { top: rooms.top, left: rooms.left, right: rooms.right, bottom: rooms.bottom }, button: { top: button.top, left: button.left, right: button.right, bottom: button.bottom }, width: el.getBoundingClientRect().width }
      })
      if (width === 1440) assert.ok(layout.area.right <= layout.rooms.left && layout.rooms.right <= layout.button.left)
      else assert.ok(layout.area.bottom <= layout.rooms.top && layout.rooms.bottom <= layout.button.top)
      assert.ok(layout.button.right - layout.button.left <= layout.width)
      await open.click()
      let dialog = page.getByRole('dialog')
      const add = () => dialog.getByRole('button', { name: ua ? '+ ДОДАТИ КІМНАТУ' : '+ PŘIDAT MÍSTNOST' })
      const apply = () => dialog.getByRole('button', { name: ua ? 'ЗАСТОСУВАТИ' : 'POUŽÍT' })
      const field = (name, n) => dialog.getByLabel(`${name} ${n}`)
      const names = ua ? ['Назва кімнати', 'Довжина (м)', 'Ширина (м)'] : ['Název místnosti', 'Délka (m)', 'Šířka (m)']
      assert.equal(await field(names[0], 1).count(), 0); assert.equal(await area.inputValue(), '72.5')
      await add().click(); await field(names[0], 1).fill('Temporary'); await dialog.getByRole('button', { name: ua ? 'СКАСУВАТИ' : 'ZRUŠIT' }).click()
      assert.equal(await area.inputValue(), '72.5'); assert.equal(await page.evaluate(() => localStorage.getItem('calls')), null)
      await open.click(); dialog = page.getByRole('dialog'); assert.equal(await field(names[0], 1).count(), 0)
      for (const [i, length, w] of [[1, '3', '4'], [2, '4', '5'], [3, '2,5', '3']]) {
        await add().click(); await field(names[0], i).fill(`Room ${i}`); await field(names[1], i).fill(length); await field(names[2], i).fill(w)
      }
      assert.match(await dialog.innerText(), /39\.5 m²/)
      await field(names[1], 1).fill('1.234'); assert.equal(await apply().isDisabled(), true)
      await field(names[1], 1).fill('3'); await add().click(); assert.equal(await apply().isDisabled(), true)
      await dialog.getByRole('button', { name: `${ua ? 'Видалити кімнату' : 'Odstranit místnost'} 4` }).click()
      assert.equal(await apply().isEnabled(), true)
      const bounds = await dialog.evaluate(el => ({ bottom: el.getBoundingClientRect().bottom, height: innerHeight, topLayer: el.matches(':modal') }))
      assert.ok(bounds.bottom <= bounds.height && bounds.topLayer)
      await apply().click(); assert.equal(await area.inputValue(), '39.5'); assert.equal(await rooms.inputValue(), '3')
      assert.equal(await page.evaluate(() => localStorage.getItem('calls')), null)
      await area.fill('40'); await rooms.fill('4'); assert.equal(await area.inputValue(), '40'); assert.equal(await rooms.inputValue(), '4')
      await area.fill('39.5'); await rooms.fill('3')
      await page.locator('button[type=submit]').click()
      await page.locator('.save-state--saved').waitFor()
      const calls = await page.evaluate(() => JSON.parse(localStorage.getItem('calls')))
      assert.equal(calls.length, 1); assert.equal(calls[0].name, 'save_project_brief'); assert.equal(calls[0].params.p_expected_revision, 0); assert.equal(Object.keys(calls[0].params.p_brief).length, 11)
      assert.deepEqual(calls[0].params.p_brief.measurements, { area_m2: 39.5, rooms: 3, extra: { ceiling: 2.8, notes: ['keep'] }, room_area_calculator_v1: { rows: [{ name: 'Room 1', length: '3', width: '4' }, { name: 'Room 2', length: '4', width: '5' }, { name: 'Room 3', length: '2,5', width: '3' }] } })
      await page.reload(); await open.click(); dialog = page.getByRole('dialog'); assert.equal(await field(names[1], 3).inputValue(), '2,5')
      await field(names[1], 1).fill('3,01'); await field(names[2], 1).fill('4,01'); assert.match(await dialog.innerText(), /39\.5701 m²/)
      await apply().click(); assert.equal(await area.inputValue(), '39.5701')
      await page.evaluate(() => localStorage.setItem('mode', 'failure')); await page.locator('button[type=submit]').click(); await page.getByRole('alert').waitFor(); assert.equal(await area.inputValue(), '39.5701')
      await page.evaluate(() => localStorage.setItem('mode', 'conflict')); await page.locator('button[type=submit]').click(); await page.getByRole('alert').filter({ hasText: ua ? 'іншому місці' : 'změněny jinde' }).waitFor(); assert.equal(await area.inputValue(), '39.5701'); assert.equal(await page.locator('button[type=submit]').isDisabled(), true)
      await open.click(); assert.equal(await field(names[1], 1).inputValue(), '3,01')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.close()
    }
  } finally { await browser?.close(); await server.close() }
})
