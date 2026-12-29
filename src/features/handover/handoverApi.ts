/* Data for «Приймання та акти»: protocols, the objects they belong to, the company and customer for the PDF. */
import type { createClient } from '@supabase/supabase-js'
import type { Handover, HandoverWork } from '../../domain/handover'
import { handoverWorks } from '../../domain/handover'
import { validWorkingEstimate } from '../estimates/utils/estimate'
import { readDnaTerms } from '../dna/service'
import { ownerTermsMap } from '../../domain/i18n/dna'
import { getDemoMode, inMode } from '../../app/demoMode'

export type Client = ReturnType<typeof createClient>
export type HandoverProject = { id: string; name: string; customer: string; contact: string; address: string; workStatus: string; works: HandoverWork[] }
export type Company = Record<string, string | null>
export type HandoverData = { projects: HandoverProject[]; handovers: Handover[]; company: Company | null; terms: Record<string, string> }
const COLUMNS = 'id,project_id,number,kind,status,handed_on,works,defects,note,signed_on,signed_by,signed_via,sent_at'
const str = (v: unknown) => typeof v === 'string' ? v : ''
type Row = Record<string, unknown>
async function rows(q: PromiseLike<{ data: unknown; error: unknown }>) { const r = await q; if (r.error) throw r.error; return (r.data ?? []) as Row[] }

export async function loadHandovers(client: Client, tenantId: string): Promise<HandoverData> {
  const from = (t: string) => client.from(t)
  const [projects, estimates, handovers, company, terms] = await Promise.all([
    rows(from('projects').select('id,name,customer_name,customer_contact,project_address,work_status,estimate_status').eq('tenant_id', tenantId).eq('estimate_status', 'approved')),
    rows(from('project_working_estimates').select('project_id,document').eq('tenant_id', tenantId)),
    rows(from('project_handovers').select(COLUMNS).eq('tenant_id', tenantId)),
    rows(from('tenant_company_profiles').select('legal_name,ico,dic,street_address,city,postal_code,contact_name,phone,contact_email').eq('tenant_id', tenantId)).catch(() => [] as Row[]),
    readDnaTerms(client, tenantId).catch(() => []),
  ])
  const docs = new Map(estimates.map(e => [str(e.project_id), e.document]))
  return {
    projects: projects.filter(p => inMode(str(p.name), getDemoMode())).map(p => {
      const doc = docs.get(str(p.id))
      return { id: str(p.id), name: str(p.name), customer: str(p.customer_name), contact: str(p.customer_contact), address: str(p.project_address), workStatus: str(p.work_status), works: validWorkingEstimate(doc) ? handoverWorks(doc) : [] }
    }),
    handovers: handovers as unknown as Handover[],
    company: (company[0] as Company | undefined) ?? null,
    terms: ownerTermsMap(terms),
  }
}

export async function createHandover(client: Client, tenantId: string, projectId: string, number: number, kind: Handover['kind'], works: HandoverWork[]) {
  const { data, error } = await client.from('project_handovers').insert({ tenant_id: tenantId, project_id: projectId, number, kind, works } as never).select(COLUMNS).single()
  if (error) throw error
  return data as unknown as Handover
}

export async function saveHandover(client: Client, h: Handover, patch: Partial<Pick<Handover, 'kind' | 'handed_on' | 'works' | 'defects' | 'note' | 'status' | 'signed_on' | 'signed_by' | 'signed_via' | 'sent_at'>>) {
  const { data, error } = await client.from('project_handovers').update(patch as never).eq('id', h.id).select(COLUMNS).single()
  if (error) throw error
  return data as unknown as Handover
}

export async function deleteHandover(client: Client, h: Handover) {
  const { error } = await client.from('project_handovers').delete().eq('id', h.id)
  if (error) throw error
}

export function handoverError(e: unknown, ua: boolean): string {
  const text = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)
  if (text.includes('handover_signed')) return ua ? 'Підписаний протокол не змінюється. Можна лише позначати недоробки виправленими.' : 'Podepsaný protokol nelze měnit. Lze jen označit vady jako odstraněné.'
  if (text.includes('duplicate') || text.includes('23505')) return ua ? 'Протокол з таким номером уже є. Оновіть сторінку.' : 'Protokol s tímto číslem už existuje. Obnovte stránku.'
  return ua ? 'Не вдалося зберегти. Спробуйте ще раз.' : 'Uložení se nepodařilo. Zkuste to znovu.'
}
