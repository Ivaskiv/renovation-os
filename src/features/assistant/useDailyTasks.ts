/* DAILY-TASKS: loads what Рулетка needs for «справи на сьогодні», keeps snoozes and the Telegram snapshot in
   assistant_task_state. Rules: src/domain/dailyTasks.ts. Real mode only writes the snapshot (ДЕМО never reaches Telegram). */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Attention } from '../../domain/portfolio'
import { buildReport } from '../../domain/reports'
import { dailyTasks, type Waiting, pruneSnoozes, taskSnapshot, tomorrow, visibleTasks, type DailyTask } from '../../domain/dailyTasks'
import { confirmed, loadReportData } from '../reports/ReportsWorkspace'
import { loadCrewFacts } from './crewData'

type Client = ReturnType<typeof createClient>
type Extra = { crew: Awaited<ReturnType<typeof loadCrewFacts>>; unbilled: string[]; noRate: string[]; waiting: Waiting[] }

export function useDailyTasks(client: Client, tenantId: string, today: string, attention: readonly Attention[] | null, demo: boolean) {
  const [extra, setExtra] = useState<Extra | null>(null), [snoozed, setSnoozed] = useState<Record<string, string>>({}), [stored, setStored] = useState(false)

  useEffect(() => {
    let live = true
    void Promise.all([
      loadCrewFacts(client, tenantId, today, demo).catch(() => null),
      loadReportData(client, tenantId).catch(() => null),
      client.from('assistant_task_state').select('snoozed').eq('tenant_id', tenantId).maybeSingle(),
      demo ? Promise.resolve([] as Waiting[]) : loadWaiting(client, tenantId).catch(() => [] as Waiting[]),
    ]).then(([crew, data, st, waiting]) => {
      if (!live) return
      const receipts = data ? confirmed(data.receipts) : []
      const month = data ? buildReport(data.projects, data.invoices, data.logs, data.kinds, { month: today.slice(0, 7) }, receipts, demo) : null
      const all = data ? buildReport(data.projects, data.invoices, data.logs, data.kinds, 'all', receipts, demo) : null
      setExtra({ crew, unbilled: month?.unbilled ?? [], noRate: all ? all.rows.filter(r => r.noRateHours > 0).map(r => r.name) : [], waiting })
      setStored(!st.error)
      setSnoozed(st.error ? {} : pruneSnoozes(((st.data as { snoozed?: Record<string, string> } | null)?.snoozed) ?? {}, today))
    })
    return () => { live = false }
  }, [client, tenantId, today, demo])

  const all: DailyTask[] = useMemo(() => attention && extra ? dailyTasks({ today, attention, crew: extra.crew, unbilled: extra.unbilled, noRate: extra.noRate, waiting: extra.waiting }) : [], [attention, extra, today])
  const tasks = useMemo(() => visibleTasks(all, snoozed, today), [all, snoozed, today])

  /* The bot's 7:00 digest repeats this list: store it whenever it changes (real mode, table present). */
  const snapshot = JSON.stringify(taskSnapshot(visibleTasks(all, snoozed, today)))
  useEffect(() => {
    if (!attention || !extra || demo || !stored) return
    const row = { tenant_id: tenantId, tasks: JSON.parse(snapshot), snoozed, computed_at: new Date().toISOString() }
    void (client.from('assistant_task_state') as unknown as { upsert: (r: typeof row) => Promise<unknown> }).upsert(row)
  }, [snapshot, snoozed, attention, extra, demo, stored, client, tenantId])

  const snooze = useCallback((key: string) => setSnoozed(s => pruneSnoozes({ ...s, [key]: tomorrow(today) }, today)), [today])
  return { ready: !!(attention && extra), tasks, total: all.length, snooze }
}

/* WAIT-01: addenda (draft / sent to the customer) and subcontractor invoices waiting for the owner */
async function loadWaiting(client: Client, tenantId: string): Promise<Waiting[]> {
  const [a, i] = await Promise.all([
    client.from('estimate_addenda').select('number,status,customer_cents,sub_cents,updated_at,project_id,projects(name)').eq('tenant_id', tenantId).in('status', ['draft', 'sent']),
    client.rpc('owner_sc_invoices'),
  ])
  type A = { number: number; status: string; customer_cents: number; sub_cents: number; updated_at: string; project_id: string; projects: { name: string } | null }
  const out: Waiting[] = ((a.data ?? []) as unknown as A[]).filter(x => x.customer_cents > 0 || x.sub_cents > 0).map(x => ({ kind: x.status === 'sent' ? 'addendum_sent' : 'addendum_draft', project: x.projects?.name ?? '', projectId: x.project_id, code: 'D' + x.number, cents: (x.customer_cents || x.sub_cents) / 100, since: x.updated_at }))
  for (const x of ((i.data ?? []) as { status: string; number: string; amount_cents: number; project: string; project_id: string; signed_at: string | null; issued: string }[]).filter(x => x.status === 'received'))
    out.push({ kind: 'sc_invoice', project: x.project, projectId: x.project_id, code: x.number, cents: x.amount_cents / 100, since: x.signed_at ?? x.issued })
  return out
}
