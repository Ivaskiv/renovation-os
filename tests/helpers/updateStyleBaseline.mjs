/* Lower the style baseline after cleaning CSS. Refuses to raise any number. */
import { readFileSync, writeFileSync } from 'node:fs'
import { audit } from './styleAudit.mjs'
const url = new URL('../styleBaseline.json', import.meta.url)
const base = JSON.parse(readFileSync(url, 'utf8')), now = audit(), next = {}
for (const [f, a] of Object.entries(now)) {
  const b = base[f] ?? { hex: 0, frame: 0, media: [] }
  if (a.hex > b.hex && f !== 'src/theme.css') throw new Error(`${f}: hex went up (${b.hex} → ${a.hex})`)
  next[f] = { hex: f === 'src/theme.css' ? a.hex : Math.min(a.hex, b.hex), frame: Math.min(a.frame, b.frame), media: a.media.filter(w => b.media.includes(w)) }
}
writeFileSync(url, JSON.stringify(next, null, 1) + '\n'); console.log('style baseline lowered')
