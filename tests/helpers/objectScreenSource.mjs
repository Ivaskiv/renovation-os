/* The object screen lives in several files (each under 600 lines). Tests that assert on its source read all of them. */
import { readdirSync, readFileSync } from 'node:fs'

const dir = new URL('../../src/features/objectScreen/', import.meta.url)
export function objectScreenSource() {
  return readdirSync(dir).filter(name => /\.(tsx|ts)$/.test(name)).sort().map(name => readFileSync(new URL(name, dir), 'utf8')).join('\n')
}
