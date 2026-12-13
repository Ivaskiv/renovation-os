import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { weekStart, moveWeek, projectColor } from '../src/features/crew/calendar.ts'

test('week navigation starts on Monday and crosses year boundaries', () => {
  const sunday = new Date(2027, 0, 3)
  assert.equal(weekStart(sunday).toDateString(), new Date(2026, 11, 28).toDateString())
  assert.equal(moveWeek(sunday, 1).toDateString(), new Date(2027, 0, 4).toDateString())
  assert.equal(moveWeek(sunday, -1).toDateString(), new Date(2026, 11, 21).toDateString())
})
test('project colours are stable', () => {
  assert.equal(projectColor('a-project'), projectColor('a-project'))
  assert.match(projectColor('a-project'), /^var\(--project-[1-4]\)$/)
})
test('authoritative project cards escape names and do not fabricate data', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { ProjectCards } = await server.ssrLoadModule('/src/features/crew/CrewWorkspace.tsx')
    const html = renderToStaticMarkup(React.createElement(ProjectCards, { projects: [{ id: '1', name: '<script>project</script>', state: 'DRAFT' }], language: 'ua' }))
    assert.match(html, /&lt;script&gt;project/)
    assert.doesNotMatch(html, /Чернетка/); assert.match(html, /unified-project-card/)
    assert.doesNotMatch(html, /<script>|год|2026/)
  } finally { await server.close() }
})
test('layout has a narrow-screen presentation and the real schedule replaces the placeholder', async () => {
  const css = await readFile(new URL('../src/features/crew/crew.css', import.meta.url), 'utf8')
  const source = await readFile(new URL('../src/features/crew/CrewWorkspace.tsx', import.meta.url), 'utf8')
  assert.match(css, /@media\(max-width:600px\)/)
  assert.match(source, /<CrewSchedule client=\{client\} tenantId=\{tenantId\}/)
  assert.doesNotMatch(source, /WorkersDemoPage|Працівники та призначення недоступні/)
  assert.doesNotMatch(source, /\.rpc\(|\.insert\(|\.update\(/)
})
