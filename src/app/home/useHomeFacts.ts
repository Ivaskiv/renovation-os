import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { AssignmentFacts, EstimateStatus, InvoiceFacts, ProjectFacts, WorkStatus } from '../../domain/portfolio'

/* Home page data: four reads in parallel for the whole tenant (no read per card).
   Each read fails on its own: a missing table or column leaves its part empty and marks it unavailable. */
export type HomeFacts = {
  status: 'idle' | 'loading' | 'ready'
  lifecycle: Map<string, Partial<ProjectFacts>>
  invoices: InvoiceFacts[]
  today: AssignmentFacts[]
  unavailable: { lifecycle: boolean; invoices: boolean; crew: boolean }
}
type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
const EMPTY: HomeFacts = { status: 'idle', lifecycle: new Map(), invoices: [], today: [], unavailable: { lifecycle: false, invoices: false, crew: false } }
const str = (v: unknown) => (typeof v === 'string' ? v : null)
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : null)
const ESTIMATE: EstimateStatus[] = ['draft', 'sent', 'approved', 'rejected']
const WORK: WorkStatus[] = ['not_started', 'in_progress', 'finished']

export function pragueToday(now: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(now)
}

async function rows(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[] | null> {
  try { const { data, error } = await query; return error || !Array.isArray(data) ? null : data as Row[] } catch { return null }
}

export function useHomeFacts(client: Client | undefined, tenantId: string, revision: number, today: string): HomeFacts {
  const [facts, setFacts] = useState<HomeFacts>(EMPTY)
  useEffect(() => {
    if (!client) return
    let live = true
    const from = (table: string) => client.from(table)
    void Promise.all([
      rows(from('projects').select('id,created_at,estimate_status,estimate_version,estimate_sent_at,work_status,approved_contract_cents').eq('tenant_id', tenantId)),
      rows(from('project_working_estimates').select('project_id,price:document->>contractPrice').eq('tenant_id', tenantId)),
      rows(from('project_invoices').select('project_id,number,amount_cents,status,due_on,paid_on').eq('tenant_id', tenantId)),
      rows(from('crew_assignments').select('member_id,project_id').eq('tenant_id', tenantId).eq('work_date', today)),
      rows(from('crew_members').select('id,name').eq('tenant_id', tenantId)),
    ]).then(([projects, prices, invoices, assignments, members]) => {
      if (!live) return
      const lifecycle = new Map<string, Partial<ProjectFacts>>()
      for (const r of projects ?? []) {
        const id = str(r.id); if (!id) continue
        const es = str(r.estimate_status), ws = str(r.work_status)
        lifecycle.set(id, {
          createdAt: str(r.created_at), estimateVersion: int(r.estimate_version) ?? 1, sentAt: str(r.estimate_sent_at),
          estimateStatus: ESTIMATE.includes(es as EstimateStatus) ? es as EstimateStatus : 'draft',
          workStatus: WORK.includes(ws as WorkStatus) ? ws as WorkStatus : 'not_started',
          approvedCents: int(r.approved_contract_cents),
        })
      }
      for (const r of prices ?? []) { const id = str(r.project_id); if (id) lifecycle.set(id, { ...lifecycle.get(id), documentPrice: str(r.price) }) }
      const names = new Map((members ?? []).map(r => [str(r.id) ?? '', str(r.name) ?? '']))
      setFacts({
        status: 'ready', lifecycle,
        invoices: (invoices ?? []).flatMap(r => {
          const projectId = str(r.project_id), status = str(r.status), amount = int(r.amount_cents)
          return projectId && amount !== null && (status === 'issued' || status === 'paid' || status === 'cancelled')
            ? [{ projectId, number: str(r.number) ?? '', amountCents: amount, status, dueOn: str(r.due_on), paidOn: str(r.paid_on) }] : []
        }),
        today: (assignments ?? []).flatMap(r => {
          const memberId = str(r.member_id), projectId = str(r.project_id)
          return memberId && projectId ? [{ memberId, projectId, memberName: names.get(memberId) || '—' }] : []
        }),
        unavailable: { lifecycle: projects === null, invoices: invoices === null, crew: assignments === null || members === null },
      })
    })
    return () => { live = false }
  }, [client, tenantId, revision, today])
  return facts
}
