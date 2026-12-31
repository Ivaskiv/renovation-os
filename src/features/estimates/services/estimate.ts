import type { createClient } from '@supabase/supabase-js'
import type { WorkingEstimate } from '../types'
import { emptyEstimate, initialEstimate, normalizeWorkingEstimate, validWorkingEstimate } from '../utils/estimate'

/* The estimate version is read before and after the document; if it moved in between (send/reopen in another tab), read once more. */
export async function readWorkingEstimate(client: ReturnType<typeof createClient>, tenantId: string, projectId: string): Promise<{ document: WorkingEstimate; revision: number; estimateVersion: number }> {
  try { return await readWorkingEstimateOnce(client, tenantId, projectId) } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '40001') return readWorkingEstimateOnce(client, tenantId, projectId)
    throw error
  }
}
async function readWorkingEstimateOnce(client: ReturnType<typeof createClient>, tenantId: string, projectId: string): Promise<{ document: WorkingEstimate; revision: number; estimateVersion: number }> {
  type ReadTable = { select: (columns: string) => { eq: (column: string, value: string) => { eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> } } } }
  const readVersion = async () => {
    const result = await (client.from('projects') as unknown as ReadTable).select('estimate_version').eq('tenant_id', tenantId).eq('id', projectId).maybeSingle()
    if (result.error) throw result.error
    const row = result.data
    if (!row || typeof row !== 'object' || !('estimate_version' in row) || typeof row.estimate_version !== 'number' || !Number.isSafeInteger(row.estimate_version) || row.estimate_version < 1) throw new Error('Invalid estimate version')
    return row.estimate_version
  }
  const estimateVersion = await readVersion()
  const source = await (client.from('project_source_imports') as unknown as ReadTable).select('sheet_name,source_payload').eq('tenant_id', tenantId).eq('project_id', projectId).maybeSingle()
  if (source.error) throw source.error
  const working = await (client.from('project_working_estimates') as unknown as ReadTable).select('revision,document').eq('tenant_id', tenantId).eq('project_id', projectId).maybeSingle()
  if (working.error) throw working.error
  if (await readVersion() !== estimateVersion) throw Object.assign(new Error('Estimate version conflict'), { code: '40001' })
  if (working.data) {
    if (typeof working.data !== 'object' || !('revision' in working.data) || typeof working.data.revision !== 'number' || !Number.isSafeInteger(working.data.revision) || working.data.revision < 1 || !('document' in working.data) || !validWorkingEstimate(working.data.document)) throw new Error('Invalid working estimate')
    return { document: normalizeWorkingEstimate(working.data.document), revision: working.data.revision, estimateVersion }
  }
  if (!source.data) return { document: emptyEstimate(), revision: 0, estimateVersion }
  if (typeof source.data !== 'object' || !('sheet_name' in source.data) || typeof source.data.sheet_name !== 'string' || !('source_payload' in source.data)) throw new Error('Invalid source sheet')
  return { document: initialEstimate(source.data.source_payload, source.data.sheet_name), revision: 0, estimateVersion }
}
export async function saveWorkingEstimate(client: ReturnType<typeof createClient>, tenantId: string, projectId: string, revision: number, document: WorkingEstimate, estimateVersion: number): Promise<number> {
  const rpc = client.rpc.bind(client) as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
  const result = await rpc.call(client, 'save_project_working_estimate', { p_tenant_id: tenantId, p_project_id: projectId, p_expected_revision: revision, p_document: normalizeWorkingEstimate(document), p_expected_version: estimateVersion })
  if (result.error) throw result.error
  const row: unknown = Array.isArray(result.data) && result.data.length === 1 ? result.data[0] : null
  if (!row || typeof row !== 'object' || !('revision' in row) || row.revision !== revision + 1) throw new Error('Save unconfirmed')
  return revision + 1
}


/* After sending or approval: saves only the owner's costs; the server refuses any change to the customer part. */
export async function saveWorkingCosts(client: ReturnType<typeof createClient>, tenantId: string, projectId: string, revision: number, document: WorkingEstimate, estimateVersion: number): Promise<number> {
  const rpc = client.rpc.bind(client) as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
  const result = await rpc.call(client, 'save_project_costs', { p_tenant_id: tenantId, p_project_id: projectId, p_expected_revision: revision, p_document: normalizeWorkingEstimate(document), p_expected_version: estimateVersion })
  if (result.error) throw result.error
  const row: unknown = Array.isArray(result.data) && result.data.length === 1 ? result.data[0] : null
  if (!row || typeof row !== 'object' || !('revision' in row) || row.revision !== revision + 1) throw new Error('Save unconfirmed')
  return revision + 1
}
