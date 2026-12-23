import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

async function load() {
  const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  return { server, m: await server.ssrLoadModule('/src/domain/portfolio.ts') }
}
const base = { customer: null, createdAt: null, estimateStatus: 'draft', estimateVersion: 1, sentAt: null, workStatus: 'not_started', approvedCents: null, documentPrice: null }
const p = (id, extra = {}) => ({ ...base, id, name: 'P' + id, ...extra })

test('contract price: frozen approved price wins, then the document price; junk and zero give null', async () => {
  const { server, m } = await load()
  try {
    assert.equal(m.contractPriceCents(4450000, '100'), 4450000)
    assert.equal(m.contractPriceCents(null, '44 500,50'), 4450050)
    assert.equal(m.contractPriceCents(0, '12'), 1200)
    for (const bad of ['', '0', 'abc', '-5', null, undefined]) assert.equal(m.contractPriceCents(null, bad), null)
  } finally { await server.close() }
})

test('stage follows work first, then the estimate; filters split active, estimate and all', async () => {
  const { server, m } = await load()
  try {
    assert.equal(m.stageOf({ estimateStatus: 'approved', workStatus: 'in_progress' }), 'work')
    assert.equal(m.stageOf({ estimateStatus: 'approved', workStatus: 'finished' }), 'done')
    assert.equal(m.stageOf({ estimateStatus: 'sent', workStatus: 'not_started' }), 'sent')
    assert.equal(m.matchesFilter('done', 'active'), false)
    assert.equal(m.matchesFilter('rejected', 'estimate'), true)
    assert.equal(m.matchesFilter('work', 'estimate'), false)
    assert.equal(m.matchesFilter('done', 'all'), true)
  } finally { await server.close() }
})

test('newest first, undated keep loader order at the end', async () => {
  const { server, m } = await load()
  try {
    const order = m.newestFirst([p('a', { createdAt: '2026-12-01' }), p('b'), p('c', { createdAt: '2026-12-20' }), p('d')]).map(x => x.id)
    assert.deepEqual(order, ['c', 'a', 'b', 'd'])
  } finally { await server.close() }
})

test('attention: overdue invoice first, then rejected, start, long wait, missing price', async () => {
  const { server, m } = await load()
  try {
    const projects = [
      p('1', { estimateStatus: 'sent', sentAt: '2026-12-01T10:00:00Z' }),
      p('2', { estimateStatus: 'sent', sentAt: '2026-12-20T10:00:00Z' }),
      p('3', { estimateStatus: 'rejected' }),
      p('4', { estimateStatus: 'approved', approvedCents: 100 }),
      p('5', { documentPrice: '' }),
      p('6', { documentPrice: '5000' }),
    ]
    const invoices = [{ projectId: '4', number: '2026-001', amountCents: 50000, status: 'issued', dueOn: '2026-12-10', paidOn: null }]
    const items = m.attentionItems(projects, invoices, '2026-12-23')
    assert.deepEqual(items.map(a => a.kind + ':' + a.projectId), ['overdue:4', 'rejected:3', 'start:4', 'waiting:1', 'noPrice:5'])
    assert.equal(items[0].days, 13)
    assert.match(m.attentionText(items[0], true), /2026-001/)
    assert.match(m.attentionText(items[3], false), /22 dní/)
  } finally { await server.close() }
})

test('money and today: paid, issued, overdue and contracts in progress; people grouped per site', async () => {
  const { server, m } = await load()
  try {
    const projects = [p('1', { estimateStatus: 'approved', workStatus: 'in_progress', approvedCents: 4450000 }), p('2', { documentPrice: '999' })]
    const money = m.moneySummary(projects, [
      { projectId: '1', number: 'a', amountCents: 100000, status: 'paid', dueOn: null, paidOn: '2026-12-01' },
      { projectId: '1', number: 'b', amountCents: 200000, status: 'issued', dueOn: '2026-12-01', paidOn: null },
      { projectId: '1', number: 'c', amountCents: 999, status: 'cancelled', dueOn: null, paidOn: null },
      { projectId: 'gone', number: 'd', amountCents: 5, status: 'paid', dueOn: null, paidOn: null },
    ], '2026-12-23')
    assert.deepEqual(money, { receivedCents: 100000, expectedCents: 200000, overdueCents: 200000, contractCents: 4450000 })
    const sites = m.todaySites([{ memberId: 'm1', memberName: 'Ivan', projectId: '1' }, { memberId: 'm2', memberName: 'Petr', projectId: '1' }, { memberId: 'm3', memberName: 'X', projectId: 'gone' }], projects)
    assert.deepEqual(sites, [{ projectId: '1', projectName: 'P1', people: ['Ivan', 'Petr'] }])
    assert.equal(m.crowns(4450000), '44\u00a0500\u00a0Kč')
  } finally { await server.close() }
})
