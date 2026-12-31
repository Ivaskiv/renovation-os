/* Work library for the object screen: system works + the company's own (estimate_work_catalog).
   New names go through the existing create_tenant_estimate_work_item RPC; the creation key makes a retry safe. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'

export type CatalogItem = { id: string; name: string; unit: string }
type Client = ReturnType<typeof createClient>
type Rpc = (fn: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>

export function normName(value: string): string { return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('uk') }

export function useWorkCatalog(client: Client, tenantId: string) {
  const [items, setItems] = useState<CatalogItem[]>([])
  useEffect(() => {
    let active = true
    const query = client.from('estimate_work_catalog').select('id,tenant_id,name,unit').or(`tenant_id.is.null,tenant_id.eq.${tenantId}`) as unknown as PromiseLike<{ data: { id: string; name: string; unit: string | null }[] | null; error: unknown }>
    query.then(({ data, error }) => { if (active && !error) setItems((data ?? []).map(item => ({ id: item.id, name: item.name, unit: item.unit ?? '' }))) }, () => undefined)
    return () => { active = false }
  }, [client, tenantId])
  const find = useCallback((name: string): CatalogItem | null => {
    const key = normName(name)
    return key ? items.find(item => normName(item.name) === key) ?? null : null
  }, [items])
  const add = useCallback(async (name: string): Promise<CatalogItem> => {
    const clean = name.trim().replace(/\s+/g, ' ')
    const storageKey = `work-library-add:${tenantId}:${normName(clean)}`
    let key = ''
    try { key = localStorage.getItem(storageKey) ?? '' } catch { key = '' }
    if (!key) { key = crypto.randomUUID(); try { localStorage.setItem(storageKey, key) } catch { /* storage unavailable: a retry gets a new key */ } }
    const rpc = client.rpc.bind(client) as unknown as Rpc
    const { data, error } = await rpc.call(client, 'create_tenant_estimate_work_item', { p_tenant_id: tenantId, p_name: clean, p_creation_key: key })
    if (error) throw error
    const row = Array.isArray(data) && data.length === 1 ? data[0] as { id?: unknown; tenant_id?: unknown; name?: unknown } : null
    if (!row || typeof row.id !== 'string' || row.tenant_id !== tenantId || typeof row.name !== 'string') throw new Error('Create unconfirmed')
    try { localStorage.removeItem(storageKey) } catch { /* ignore */ }
    const item: CatalogItem = { id: row.id, name: row.name, unit: '' }
    setItems(previous => [...previous.filter(entry => entry.id !== item.id), item])
    return item
  }, [client, tenantId])
  return { items, find, add }
}
