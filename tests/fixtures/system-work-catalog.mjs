import { readFileSync } from 'node:fs'
const sql = readFileSync(new URL('../../supabase/migrations/20261126150017_estimate_work_catalog_system.sql', import.meta.url), 'utf8')
export const systemWorkCatalog = Array.from(sql.matchAll(/\('([0-9a-f-]{36})','([^']+)',(null|'[^']+'),'([^']+)'\)/g), ([, id, description, unit, source]) => ({ id, description, ...(unit === 'null' ? {} : { unit: unit.slice(1, -1) }), source }))
