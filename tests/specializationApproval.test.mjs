import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { createServer } from 'vite'
import readXlsx from 'read-excel-file/node'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

test('workbook draft specializations remain unapproved and duplicate IDs are rejected', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { specializationDrafts, SpecializationApproval } = await server.ssrLoadModule('/src/features/crew/SpecializationApproval.tsx')
    const file = (await readdir('references')).find(name => name.endsWith('.xlsx'))
    const sheets = await readXlsx('references/' + file)
    const entries = specializationDrafts(sheets)
    assert.equal(entries.length, 20)
    assert.ok(entries.every(entry => entry.source_status === 'Проєкт, затвердити' && !('status' in entry)))
    const sheet = sheets.find(item => item.sheet === 'Спеціалізації')
    assert.throws(() => specializationDrafts([{ ...sheet, data: [...sheet.data, sheet.data[1]] }]))
    assert.throws(() => specializationDrafts([]))
    const html = renderToStaticMarkup(React.createElement(SpecializationApproval, { client: {}, tenantId: 'tenant', language: 'ua' }))
    assert.match(html, /Спеціалізації команди/)
    assert.doesNotMatch(html, /Олексій|Петро|Віктор/)
  } finally { await server.close() }
})
