import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { readFile } from 'node:fs/promises'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const item = { id: 1, kind: 'item', description: 'Work', quantity: '2', unit: 'ks', rate: '900', purchaser: '', costs: { materials: '1', delivery: '2', labor: '3', other: '4' } }
const document = { version: 1, source: null, contractPrice: '100', rows: { work: [item], labor: [], materials: [], transport: [], other: [] } }
async function renderWith(doc) {
  const server = await createServer({ configFile: false, envDir: false, plugins: [{ name: 'card-financial-fixture', enforce: 'pre', transform(code, id) {
    return id.endsWith('/src/features/projects/ProjectsPanel.tsx') ? code.replace('useState<{ tenantId: string; projectId: string; figures: PortfolioFigures; rows?: number } | null>(null)', `useState({ tenantId: 'tenant', projectId: 'id', figures: portfolioFigures(${JSON.stringify(doc)}) })`) : null
  } }], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { ProjectCard } = await server.ssrLoadModule('/src/features/projects/ProjectsPanel.tsx')
    return renderToStaticMarkup(createElement(ProjectCard, { project: { id: 'id', tenant_id: 'tenant', name: 'Site', state: 'DRAFT', customer_name: null }, tenantId: 'tenant', language: 'ua', color: 'var(--project-1)', onOpen() {}, onDelete() {}, onArchive() {} }))
  } finally { await server.close() }
}
test('card uses complete planned costs once and never treats draft contract or client rates as confirmed income or payroll', async () => {
  const html = await renderWith(document)
  assert.match(html, /ПЛАНОВА СУМА<\/span><strong>—/)
  assert.match(html, /ПЛАНОВИЙ ПРИБУТОК<\/span><strong>—/)
  assert.match(html, /ВИТРАТИ<\/span><strong>10,00 Kč/)
  assert.match(html, /З них зарплати<\/span><strong>—/)
  assert.doesNotMatch(html, /100,00 Kč|900,00 Kč|Чернетка|>ВІДКРИТИ STAVBU</)
  assert.match(html, /project-card-hint">Надішліть кошторис замовнику/, 'complete draft: the next step, not «Дані неповні»')
})
test('empty price and partial costs remain unknown and do not fabricate zeros or profit', async () => {
  const html = await renderWith({ ...document, contractPrice: '', rows: { ...document.rows, work: [{ ...item, costs: { materials: '1' } }] } })
  assert.match(html, /ВИТРАТИ<\/span><strong>—/)
  assert.match(html, /ПЛАНОВА СУМА<\/span><strong>—/)
  assert.match(html, /ПЛАНОВИЙ ПРИБУТОК<\/span><strong>—/)
  assert.doesNotMatch(html, /0,00 Kč|1,00 Kč/)
})

test('shared card reserves at least 20px below the decoration for the entire financial section', async () => {
  const css = await readFile(new URL('../src/App.css', import.meta.url), 'utf8')
  const rule = selector => css.match(new RegExp(selector + '\\{([^}]*)\\}'))?.[1] ?? ''
  const px = (body, property) => Number(body.match(new RegExp('(?:^|;)' + property + ':(-?[0-9.]+)px'))?.[1])
  const card = rule('\\.unified-project-card')
  const motif = rule('\\.unified-project-card::before')
  const heading = rule('\\.unified-project-card h2')
  const summary = rule('\\.unified-project-card \\.project-financial-summary')
  const paddingTop = Number(card.match(/padding:([0-9.]+)px/)?.[1])
  const angle = Number(motif.match(/rotate\(([-0-9.]+)deg\)/)?.[1]) * Math.PI / 180
  const height = px(motif, 'height'), width = px(motif, 'width')
  // The unrounded rotated rectangle bounds the visible rounded decoration.
  const motifBottom = px(motif, 'top') + height / 2 + (height * Math.cos(angle) + width * Math.sin(angle)) / 2
  assert.ok(paddingTop + px(heading, 'min-height') + px(summary, 'margin-top') - motifBottom >= 20)
})

test('card hint names the one missing step', async () => {
  const v = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  const { cardHint } = await v.ssrLoadModule('/src/domain/projectCard.ts'); await v.close()
  assert.match(cardHint({ rows: 0, hasPrice: false, costsComplete: false })[0], /Додайте роботи/)
  assert.match(cardHint({ rows: 3, hasPrice: false, costsComplete: false })[0], /Допишіть витрати/)
  assert.match(cardHint({ rows: 3, hasPrice: false, costsComplete: true })[0], /ціну договору/)
  assert.match(cardHint({ rows: 3, hasPrice: false, costsComplete: true })[1], /smluvní cenu/)
  assert.match(cardHint(null)[0], /Відкрийте/)
})
