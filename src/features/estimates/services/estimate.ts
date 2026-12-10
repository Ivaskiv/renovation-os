import type { createClient } from '@supabase/supabase-js'
import type { WorkingEstimate } from '../types'
import { emptyEstimate, initialEstimate, normalizeWorkingEstimate, validWorkingEstimate } from '../utils/estimate'

export async function readWorkingEstimate(client: ReturnType<typeof createClient>, tenantId: string, projectId: string): Promise<{ document: WorkingEstimate; revision: number }> {
  type ReadTable = { select: (columns: string) => { eq: (column: string, value: string) => { eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> } } } }
  const source = await (client.from('project_source_imports') as unknown as ReadTable).select('sheet_name,source_payload').eq('tenant_id', tenantId).eq('project_id', projectId).maybeSingle()
  if (source.error) throw source.error
  const working = await (client.from('project_working_estimates') as unknown as ReadTable).select('revision,document').eq('tenant_id', tenantId).eq('project_id', projectId).maybeSingle()
  if (working.error) throw working.error
  if (working.data) {
    if (typeof working.data !== 'object' || !('revision' in working.data) || typeof working.data.revision !== 'number' || !Number.isSafeInteger(working.data.revision) || working.data.revision < 1 || !('document' in working.data) || !validWorkingEstimate(working.data.document)) throw new Error('Invalid working estimate')
    return { document: normalizeWorkingEstimate(working.data.document), revision: working.data.revision }
  }
  if (!source.data) return { document: emptyEstimate(), revision: 0 }
  if (typeof source.data !== 'object' || !('sheet_name' in source.data) || typeof source.data.sheet_name !== 'string' || !('source_payload' in source.data)) throw new Error('Invalid source sheet')
  return { document: initialEstimate(source.data.source_payload, source.data.sheet_name), revision: 0 }
}
export async function saveWorkingEstimate(client: ReturnType<typeof createClient>, tenantId: string, projectId: string, revision: number, document: WorkingEstimate): Promise<number> {
  const rpc = client.rpc as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
  const result = await rpc.call(client, 'save_project_working_estimate', { p_tenant_id: tenantId, p_project_id: projectId, p_expected_revision: revision, p_document: normalizeWorkingEstimate(document) })
  if (result.error) throw result.error
  const row: unknown = Array.isArray(result.data) && result.data.length === 1 ? result.data[0] : null
  if (!row || typeof row !== 'object' || !('revision' in row) || row.revision !== revision + 1) throw new Error('Save unconfirmed')
  return revision + 1
}

