import type { createClient, SupabaseClient } from '@supabase/supabase-js'
import { collectOwnerTerms, uniqueOwnerTerms, type DnaTerm } from '../../domain/i18n/dna'
import { validWorkingEstimate } from '../estimates/utils/estimate'

export type DnaClient = ReturnType<typeof createClient>
type DnaRecord = DnaTerm & { tenant_id: string; created_at: string }
type EstimateRecord = { tenant_id: string; project_id: string; document: unknown }
type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] }
type DnaDatabase = { public: { Tables: { tenant_dna_terms: Table<DnaRecord>; project_working_estimates: Table<EstimateRecord> }; Views: Record<never, never>; Functions: { merge_tenant_dna_terms: { Args: { p_tenant_id: string; p_terms: Record<string, string> }; Returns: undefined } }; Enums: Record<never, never>; CompositeTypes: Record<never, never> } }
const db = (client: DnaClient) => client as unknown as SupabaseClient<DnaDatabase>
export const dnaChanged = 'renovation:dna-changed'

export async function readDnaTerms(client: DnaClient, tenantId: string): Promise<DnaTerm[]> {
  const rows: DnaTerm[] = []
  for (let from = 0; ; from += 500) {
    const { data, error } = await db(client).from('tenant_dna_terms').select('id,ua,cs,source,verified,updated_at').eq('tenant_id', tenantId).order('id').range(from, from + 499)
    if (error) throw error
    rows.push(...(data ?? []) as DnaTerm[])
    if (!data || data.length < 500) return rows.sort((a, b) => a.ua.localeCompare(b.ua, 'uk'))
  }
}

export async function scanDnaTerms(client: DnaClient, tenantId: string): Promise<number> {
  const terms: string[] = []
  for (let from = 0; ; from += 100) {
    const { data, error } = await db(client).from('project_working_estimates').select('document,project_id').eq('tenant_id', tenantId).order('project_id').range(from, from + 99)
    if (error) throw error
    for (const row of data ?? []) {
      if (!validWorkingEstimate(row.document)) throw new Error('invalid_estimate')
      terms.push(...collectOwnerTerms(row.document))
    }
    if (!data || data.length < 100) break
  }
  const unique = uniqueOwnerTerms(terms)
  const valid = unique.filter(term => [...term].length <= 200)
  for (let i = 0; i < valid.length; i += 50) {
    const { error } = await db(client).rpc('merge_tenant_dna_terms', { p_tenant_id: tenantId, p_terms: Object.fromEntries(valid.slice(i, i + 50).map(ua => [ua, ''])) })
    if (error) throw error
  }
  return unique.length - valid.length
}

export async function updateDnaTerm(client: DnaClient, tenantId: string, row: DnaTerm, patch: Pick<DnaTerm, 'cs' | 'source' | 'verified'>) {
  const { data, error } = await db(client).from('tenant_dna_terms').update(patch).eq('tenant_id', tenantId).eq('id', row.id).eq('updated_at', row.updated_at).select('id,ua,cs,source,verified,updated_at').single()
  if (error || !data) throw error ?? new Error('conflict')
  return data as DnaTerm
}

export async function removeDnaTerm(client: DnaClient, tenantId: string, row: DnaTerm) {
  const { data, error } = await db(client).from('tenant_dna_terms').delete().eq('tenant_id', tenantId).eq('id', row.id).eq('updated_at', row.updated_at).select('id').single()
  if (error || !data) throw error ?? new Error('conflict')
}

export async function translateDnaTerms(client: DnaClient, tenantId: string, terms: string[]) {
  for (let i = 0; i < terms.length; i += 50) {
    const { error } = await client.functions.invoke('translate-terms', { body: { tenantId, terms: terms.slice(i, i + 50) } })
    if (error) {
      const response = error.context
      if (response instanceof Response && response.status === 503) {
        const body = await response.json().catch(() => null)
        if (body?.error === 'provider_not_configured') throw new Error('provider_not_configured')
      }
      throw error
    }
  }
}

/* Manual term. The key column `ua` is the owner's own term in whatever language they write (UA or CZ);
   `cs` is the Czech text for documents. A Czech owner's term is already Czech, so it is its own translation. */
export async function addDnaTerm(client: DnaClient, tenantId: string, term: string, translation: string, language: 'ua' | 'cz') {
  const ua = term.trim().replace(/\s+/g, ' '), cs = (language === 'cz' ? ua : translation.trim().replace(/\s+/g, ' '))
  if (!ua || [...ua].length > 200 || [...cs].length > 200) throw new Error('invalid_term')
  const { error } = await db(client).from('tenant_dna_terms').insert({ tenant_id: tenantId, ua, cs, source: 'owner', verified: !!cs })
  if (error) throw new Error(error.code === '23505' ? 'duplicate_term' : 'insert_failed')
}
