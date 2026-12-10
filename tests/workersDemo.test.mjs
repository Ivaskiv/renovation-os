import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('Crew demo renders the supplied fixture and approves only selected demo entries', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const data = await server.ssrLoadModule('/src/features/crew/workersDemoData.ts')
    const { summarize, approvePending, paymentPeriodTotals } = await server.ssrLoadModule('/src/features/crew/workersDemoLogic.ts')
    const { default: Demo } = await server.ssrLoadModule('/src/features/crew/WorkersDemoPage.tsx')
    assert.deepEqual(data.demoWorkers.map(w => [w.firstName, w.rateCZK]), [['DIMA', 200], ['MIŠA', 300], ['SLAVKO', 220], ['NAZAR', 200], ['VOLODIA', 350]])
    assert.equal(data.demoSpecializations.length, 20)
    assert.ok(data.demoSpecializations.every(s => s.approvalStatus === 'DRAFT'))
    const initial = summarize(data.demoWorkers, data.demoShifts, data.demoPayments, 'day')
    assert.equal(initial.reportedHours, 55)
    assert.equal(initial.approvedHours, 0)
    assert.equal(initial.approvedAccrualCZK, 0)
    const entries = data.demoShifts.filter(s => s.origin === 'OWNER_DEMO')
    assert.ok(entries.every(s => s.date === '2026-11-20' && s.projectId === 'kralupy2' && s.actualHours === 11 && s.status === 'PENDING'))
    const approved = approvePending(data.demoShifts, entries.map(s => s.id))
    assert.equal(summarize(data.demoWorkers, approved, data.demoPayments, 'day').approvedAccrualCZK, 13970)
    assert.deepEqual(approvePending(approved, entries.map(s => s.id)), approved)
    assert.equal(paymentPeriodTotals(data.demoPayments, '2026-11').advances, 1500)
    const html = renderToStaticMarkup(React.createElement(Demo))
    assert.match(html, /Розділи команди/)
    for (const name of ['DIMA', 'MIŠA', 'SLAVKO', 'NAZAR', 'VOLODIA']) assert.match(html, new RegExp(name))
    assert.match(html, /55 год/)
    assert.match(html, /0 год/)
    assert.doesNotMatch(html, /Мініап працівника|rw-projects|Виплачено|14[\s\u00a0]*500/)
    const { CrewWorkspace } = await server.ssrLoadModule('/src/features/crew/CrewWorkspace.tsx')
    const crewHtml = renderToStaticMarkup(React.createElement(CrewWorkspace, { client: {}, tenantId: 'test', language: 'ua', loadProjects: async () => [], onNewProject() {}, onOpenProject() {}, onDeleteProject() {}, onArchiveProject() {} }))
    assert.match(crewHtml, /Розділи команди/)
    assert.match(crewHtml, /<h2 id="crew-projects">STAVBY<\/h2>/)
    assert.ok(crewHtml.indexOf('id="workers"') < crewHtml.indexOf('id="crew-projects"'))
  } finally { await server.close() }
})

test('demo is reachable within Crew and remains isolated from persistence', async () => {
  const crew = await readFile(new URL('../src/features/crew/CrewWorkspace.tsx', import.meta.url), 'utf8')
  assert.match(crew, /demoActive && <WorkersDemoPage/)
  assert.match(crew, /<ProjectCards/)
  assert.match(crew, /<SpecializationApproval/)
  assert.doesNotMatch(crew, /view === 'workers-demo'/)
  for (const file of ['workersDemoData.ts', 'workersDemoLogic.ts']) {
    const source = await readFile(new URL(`../src/features/crew/${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /localStorage|\.from\(|\.rpc\(|fetch\(/)
  }
})
