import { test } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('selected project header uses persisted fields, real lifecycle and available actions in UA/CZ', async () => {
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'header-test', enforce: 'pre', transform(code, id) { return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('function ProjectHeader(', 'export function ProjectHeader(') : null } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { ProjectHeader } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    const project = { id: 'p', tenant_id: 't', name: 'Fanda', customer_name: null, state: 'DRAFT' }
    for (const language of ['ua', 'cz']) {
      const props = { project, archived: false, language, view: 'estimate', calculatorOpen: true, onBack() {}, onToggle() {}, onDelete() {} }
      const html = renderToStaticMarkup(React.createElement(ProjectHeader, props))
      assert.match(html, /Fanda/)
      assert.match(html, language === 'ua' ? /ПІДГОТОВКА/ : /PŘÍPRAVA/)
      assert.match(html, language === 'ua' ? /Активні об&#x27;єкти/ : /Aktivní stavby/)
      assert.doesNotMatch(html, /У роботі|V práci/)
      assert.doesNotMatch(html, /Не вказано|Neuvedeno/)
      assert.doesNotMatch(html, /Погоджено|Schváleno/)
      assert.match(html, /aria-expanded="true"/)
      assert.match(html, language === 'ua' ? /ВИДАЛИТИ STAVBU/ : /SMAZAT STAVBU/)
      const saved = renderToStaticMarkup(React.createElement(ProjectHeader, { ...props, project: { ...project, customer_name: 'Saved Client', state: 'ACTIVE' }, view: 'invoice' }))
      assert.match(saved, /Saved Client/)
      assert.match(saved, language === 'ua' ? /Активний/ : /Aktivní/)
      assert.match(saved, language === 'ua' ? /Фактура клієнту/ : /Faktura zákazníkovi/)
      assert.doesNotMatch(saved, /ВИДАЛИТИ STAVBU|SMAZAT STAVBU/)
      const completed = renderToStaticMarkup(React.createElement(ProjectHeader, { ...props, project: { ...project, state: 'COMPLETED' } }))
      assert.match(completed, language === 'ua' ? /Завершен/ : /Dokončen/)
      const archived = renderToStaticMarkup(React.createElement(ProjectHeader, { ...props, archived: true }))
      assert.match(archived, language === 'ua' ? /Архів/ : /Archiv/)
    }
    let back = 0, toggle = 0, deleted = 0
    const tree = ProjectHeader({ project, archived: false, language: 'ua', view: 'estimate', calculatorOpen: true, onBack: () => back++, onToggle: () => toggle++, onDelete: () => deleted++ })
    tree.props.children[0].props.children[0].props.children[0].props.onClick()
    tree.props.children[1].props.children[0].props.onClick()
    tree.props.children[1].props.children[1].props.onClick()
    assert.deepEqual([back, toggle, deleted], [1, 1, 1])
  } finally { await server.close() }
})
