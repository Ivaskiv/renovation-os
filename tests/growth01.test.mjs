import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const g = await server.ssrLoadModule('/src/domain/growth.ts')
test.after(() => server.close())
const row = (id, name, qty, unit, price) => ({ id, group: '', name, qty, unit, price })
const O = (o) => ({ id: 'a', name: 'Kralupy 2', customer: 'Jan Novák', contact: '777 123 456, jan@x.cz', workStatus: 'in_progress', estimateStatus: 'approved', sentAt: null, accepted: false, rows: [], ...o })
const crew = { rateKc: 250, costPerHour: 250, speed: 1 }
const norms = { 'монтаж гіпсокартону|м²': 16, 'шпаклювання|м²': 40 }

test('work kinds across objects: the owner example leaves 58.3 % (175 of 300 Kč); a cheap one needs a higher price', () => {
  const objs = [O({ rows: [row('1', 'Монтаж гіпсокартону', '120', 'м²', '300'), row('2', 'Шпаклювання', '100', 'м²', '50')] }), O({ id: 'b', name: 'Byt', rows: [row('3', 'Монтаж гіпсокартону', '40', 'м²', '300')] }), O({ id: 'd', name: 'ДЕМО · X', rows: [row('4', 'Шпаклювання', '999', 'м²', '1')] })]
  const kinds = g.workKinds(objs, norms, crew)
  const sdk = kinds.find(k => k.name === 'Монтаж гіпсокартону')
  assert.equal(sdk.objects, 2); assert.equal(sdk.qty, 160); assert.equal(sdk.leftPct, 58.3); assert.equal(sdk.fairPrice, 170)
  const sp = kinds.find(k => k.name === 'Шпаклювання')
  assert.equal(sp.qty, 100, 'ДЕМО is not counted'); assert.equal(sp.leftPct, 0)
  assert.equal(sp.fairPrice, 70, '50 Kč/m² costs 50 → 25 % needs ~66.7, rounded up to 70')
  const a = g.workAdvice(kinds)
  assert.deepEqual(a.best.map(k => k.name), ['Монтаж гіпсокартону']); assert.deepEqual(a.fix.map(k => k.name), ['Шпаклювання'])
})

test('works without a norm are counted for advice', () => {
  const kinds = g.workKinds([O({ rows: [row('1', 'Обклад', '10', 'м²', '900')] })], {}, crew)
  assert.equal(kinds[0].leftPct, null); assert.equal(g.workAdvice(kinds).noNorm, 1)
})

test('money signals: overdue invoices, estimate waiting 5+ days, work without any invoice', () => {
  const objs = [O({ id: 'w', name: 'Wait', estimateStatus: 'sent', sentAt: '2026-12-20T10:00:00Z' }), O({ id: 'n', name: 'NoInv' }), O({ id: 'f', name: 'Fresh', estimateStatus: 'sent', sentAt: '2026-12-26T10:00:00Z' })]
  const inv = [{ projectId: 'x', projectName: 'X', amountCents: 500000, status: 'issued', dueOn: '2026-12-01' }, { projectId: 'y', projectName: 'ДЕМО · Y', amountCents: 9, status: 'issued', dueOn: '2026-12-01' }]
  const s = g.moneySignals(objs, inv, '2026-12-28')
  assert.deepEqual(s.map(x => x.kind), ['overdue', 'waiting', 'unsent'])
  assert.equal(s[0].amountCents, 500000)
})

test('review candidates and messages; Czech phone gets +420', () => {
  const c = g.reviewCandidates([O({ workStatus: 'finished' }), O({ id: 'z', accepted: true, contact: '' }), O({ id: 'q' }), O({ id: 'dd', name: 'ДЕМО · D', workStatus: 'finished' })])
  assert.deepEqual(c.map(x => x.id), ['a', 'z'])
  assert.equal(c[0].phone, '+420777123456'); assert.equal(c[0].email, 'jan@x.cz'); assert.equal(c[1].phone, null)
  assert.match(g.reviewMessage('cz', 'Jan Novák', 'Firma s.r.o.', 'https://g.page/r/x'), /^Dobrý den Jan, děkujeme, že jste si vybrali Firma s\.r\.o\.[\s\S]*https:\/\/g\.page\/r\/x/)
  assert.match(g.leadPost('cz', { company: 'Firma', city: 'Praha', phone: '777', trades: ['Obklady', 'Sádrokarton'], done: 3 }), /Firma — rekonstrukce na klíč · Praha a okolí\.\nDěláme: Obklady, Sádrokarton\.\nDokončené zakázky: 3\./)
})
