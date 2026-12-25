import type { WorkingEstimate } from '../../features/estimates/types/index.ts'
import { translateCs } from './translate.ts'

export type DnaTerm = { id: string; ua: string; cs: string; source: 'owner' | 'ai'; verified: boolean; updated_at: string }
export type DnaFilter = 'all' | 'missing' | 'unverified'
const key = (text: string) => text.trim().toLowerCase()

export function uniqueOwnerTerms(terms: string[]): string[] {
  const values = new Map<string, string>()
  for (const raw of terms) {
    const term = raw.trim()
    if (/[\u0400-\u04ff]/.test(term) && !values.has(key(term))) values.set(key(term), term)
  }
  return [...values.values()]
}

export function collectOwnerTerms(doc: WorkingEstimate): string[] {
  const terms: string[] = []
  for (const row of doc.rows.work) {
    if (row.kind === 'section') terms.push(row.description)
    else if ((!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM')) {
      terms.push(row.description, row.source?.groupKey ?? (row.category || row.source?.category || ''))
      terms.push(...(row.materialDetail?.items.map(item => item.name) ?? []))
    }
  }
  for (const row of doc.rows.materials) {
    if (row.kind === 'section' || ((!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))) terms.push(row.description)
  }
  return uniqueOwnerTerms(terms)
}

export function ownerTermsMap(rows: Pick<DnaTerm, 'ua' | 'cs'>[]): Record<string, string> {
  return Object.fromEntries(rows.filter(row => row.cs.trim()).map(row => [row.ua.trim(), row.cs.trim()]))
}

export function untranslated(terms: string[], rows: Pick<DnaTerm, 'ua' | 'cs'>[]): string[] {
  const known = new Set(rows.filter(row => row.cs.trim()).map(row => key(row.ua)))
  return uniqueOwnerTerms(terms).filter(term => !known.has(key(term)))
}

/* Only an explicit DNA match can translate user data; interface phrases are never a fallback. */
export function displayOwnerTerm(text: string, language: 'ua' | 'cz', terms: Record<string, string>): string {
  const match = Object.keys(terms).find(ua => key(ua) === key(text))
  const cs = match === undefined ? undefined : terms[match]
  return language === 'cz' && cs
    ? translateCs(text, { [text.trim()]: cs }).text : text
}

export function filterDnaTerms(rows: DnaTerm[], filter: DnaFilter, search: string): DnaTerm[] {
  const query = key(search)
  return rows.filter(row => (filter === 'all' || (filter === 'missing' ? !row.cs.trim() : !row.verified)) &&
    (!query || key(row.ua).includes(query) || key(row.cs).includes(query)))
}

export function aiCandidates(rows: DnaTerm[]): string[] {
  return rows.filter(row => !row.cs.trim() && !row.verified && row.source !== 'owner').map(row => row.ua)
}
