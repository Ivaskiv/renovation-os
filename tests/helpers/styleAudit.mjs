/* Style audit: what each CSS file uses outside the single source of tokens (src/theme.css). */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = new URL('../..', import.meta.url).pathname
const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.css') ? [p] : [] })
const FRAME = /(^|[}\s,])\.app-shell\s+\.(main|content|sidebar)\s*[{,]|(^|[}\s,])\.(main|content)\s*\{/g

export function audit() {
  const out = {}
  for (const p of walk(join(root, 'src'))) {
    const s = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const media = new Set()
    for (const m of s.matchAll(/@media[^{]*/g)) for (const w of m[0].matchAll(/width\s*:\s*(\d+)px/g)) media.add(Number(w[1]))
    out[relative(root, p)] = { hex: (s.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).length, frame: (s.match(FRAME) ?? []).length, media: [...media].sort((a, b) => a - b) }
  }
  return out
}
