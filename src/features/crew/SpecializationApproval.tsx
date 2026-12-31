import { useEffect, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import readXlsxFile from 'read-excel-file/universal'

type Client = ReturnType<typeof createClient>
type Entry = { code: string; name_cs: string; name_uk: string; source_status: string; status: 'DRAFT' | 'APPROVED' }

export function specializationDrafts(sheets: Awaited<ReturnType<typeof readXlsxFile>>) {
  const sheet = sheets.find(item => item.sheet === 'Спеціалізації')
  const header = sheet?.data[0]
  if (!sheet || !header || ['ID', 'Назва CZ', 'Назва UA', 'Статус'].some((value, i) => header[[0, 1, 2, 6][i]] !== value)) throw new Error('Invalid workbook')
  const seen = new Set<string>()
  return sheet.data.slice(1).filter(row => row.some(value => value !== null)).map(row => {
    const [code, name_cs, name_uk, source_status] = [row[0], row[1], row[2], row[6]]
    if (typeof code !== 'string' || !/^[a-z0-9_]{1,64}$/.test(code) || seen.has(code) || typeof name_cs !== 'string' || !name_cs.trim() || name_cs.length > 160 || typeof name_uk !== 'string' || !name_uk.trim() || name_uk.length > 160 || typeof source_status !== 'string' || !source_status.trim() || source_status.length > 160) throw new Error('Invalid specialization')
    seen.add(code)
    return { code, name_cs: name_cs.trim(), name_uk: name_uk.trim(), source_status: source_status.trim() }
  })
}

export function SpecializationApproval({ client, tenantId, language }: { client: Client; tenantId: string; language: 'ua' | 'cz' }) {
  const ua = language === 'ua'
  const [entries, setEntries] = useState<Entry[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'busy' | 'error'>('loading')
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'draft' | 'approved'>('all')
  const [pending, setPending] = useState<string[] | null>(null)
  const [message, setMessage] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const inFlight = useRef(false)
  useEffect(() => {
    let current = true
    void (async () => {
      setState('loading')
      const all: Entry[] = []
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await client.from('tenant_specializations').select('code,name_cs,name_uk,source_status,status').eq('tenant_id', tenantId).order('code').range(offset, offset + 999)
        if (!current) return
        if (error || !Array.isArray(data)) throw error || new Error('Invalid data')
        all.push(...data as Entry[])
        if (data.length < 1000) break
      }
      if (current) { const draftCodes = new Set(all.filter(row => row.status === 'DRAFT').map(row => row.code)); setEntries(all); setSelected(previous => new Set([...previous].filter(code => draftCodes.has(code)))); setState('ready') }
    })().catch(() => { if (current) setState('error') })
    return () => { current = false }
  }, [client, tenantId, revision])
  useEffect(() => {
    if (pending && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [pending])
  async function importFile(file: File) {
    if (inFlight.current) return
    inFlight.current = true; setState('busy'); setMessage(null)
    try {
      const drafts = specializationDrafts(await readXlsxFile(await file.arrayBuffer()))
      if (!drafts.length) throw new Error('Empty workbook')
      const table = client.from('tenant_specializations') as unknown as { upsert: (rows: unknown[], options: { onConflict: string; ignoreDuplicates: boolean }) => PromiseLike<{ error: unknown }> }
      const { error } = await table.upsert(drafts.map(entry => ({ ...entry, tenant_id: tenantId })), { onConflict: 'tenant_id,code', ignoreDuplicates: true })
      if (error) throw error
      setRevision(value => value + 1)
    } catch { setState('error') } finally { inFlight.current = false }
  }
  async function approve(codes: string[]) {
    if (inFlight.current) return
    inFlight.current = true; setPending(null); dialog.current?.close(); setState('busy'); setMessage(null)
    try {
      const rpc = client.rpc.bind(client) as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
      const { data, error } = await rpc.call(client, 'approve_tenant_specializations', { p_tenant_id: tenantId, p_codes: codes })
      if (error || typeof data !== 'number' || !Number.isInteger(data) || data < 0 || data > codes.length) throw error || new Error('Invalid response')
      setSelected(new Set()); setMessage(data); setRevision(value => value + 1)
    } catch { setState('error') } finally { inFlight.current = false }
  }
  const drafts = entries.filter(item => item.status === 'DRAFT')
  const filtered = entries.filter(item => (filter === 'all' || (filter === 'draft' ? item.status === 'DRAFT' : item.status === 'APPROVED')) && `${item.name_cs} ${item.name_uk} ${item.code}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  function toggle(code: string, checked: boolean) { setSelected(previous => { const next = new Set(previous); if (checked) next.add(code); else next.delete(code); return next }) }
  return <section className="crew-panel specialization-panel">
    <h2>{ua ? 'Спеціалізації команди' : 'Specializace týmu'}</h2>
    <p>{ua ? 'Завантажте словник і перевірте спеціалізації перед затвердженням.' : 'Nahrajte slovník a před schválením zkontrolujte specializace.'}</p>
    {state === 'error' && <p role="alert">{ua ? 'Не вдалося завантажити або зберегти спеціалізації. Перевірте доступ і файл.' : 'Specializace se nepodařilo načíst nebo uložit. Zkontrolujte přístup a soubor.'} <button type="button" onClick={() => setRevision(value => value + 1)}>{ua ? 'Спробувати ще раз' : 'Zkusit znovu'}</button></p>}
    {(state === 'loading' || state === 'busy') && <p role="status">{ua ? 'Зачекайте…' : 'Počkejte…'}</p>}
    {message !== null && state === 'ready' && <p role="status">{ua ? `Затверджено: ${message}` : `Schváleno: ${message}`}</p>}
    {state !== 'loading' && state !== 'error' && <p className="specialization-counts">{ua ? `Усього: ${entries.length} · На перевірці: ${drafts.length} · Затверджено: ${entries.length - drafts.length}` : `Celkem: ${entries.length} · Ke kontrole: ${drafts.length} · Schváleno: ${entries.length - drafts.length}`}</p>}
    <div className="crew-actions specialization-actions"><button type="button" className="new-project-button" disabled={state !== 'ready' || selected.size === 0} onClick={() => setPending([...selected])}>{ua ? 'ЗАТВЕРДИТИ ВСІ' : 'SCHVÁLIT VŠE'} ({selected.size})</button><button type="button" disabled={state !== 'ready' || drafts.length === 0} onClick={() => setSelected(new Set(drafts.map(item => item.code)))}>{ua ? 'Обрати всі чернетки' : 'Vybrat všechny návrhy'}</button><button type="button" disabled={state !== 'ready' || selected.size === 0} onClick={() => setSelected(new Set())}>{ua ? 'Зняти вибір' : 'Zrušit výběr'}</button></div>
    <label className="specialization-file">{ua ? 'Завантажити XLSX зі спеціалізаціями' : 'Nahrát XLSX se specializacemi'} <input type="file" accept=".xlsx" disabled={state !== 'ready'} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void importFile(file) }} /></label>
    <details className="specialization-list"><summary>{ua ? 'Показати список' : 'Zobrazit seznam'}{state !== 'loading' && state !== 'error' ? ` (${filtered.length})` : ''}</summary><div className="specialization-filters"><label>{ua ? 'Пошук' : 'Hledat'} <input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label><label>{ua ? 'Статус' : 'Stav'} <select value={filter} onChange={event => setFilter(event.target.value as typeof filter)}><option value="all">{ua ? 'Усі' : 'Vše'}</option><option value="draft">{ua ? 'На перевірці' : 'Ke kontrole'}</option><option value="approved">{ua ? 'Затверджено' : 'Schváleno'}</option></select></label></div>
      {state === 'ready' && filtered.length === 0 && <p>{ua ? 'Спеціалізацій не знайдено.' : 'Žádné specializace nebyly nalezeny.'}</p>}
      <ul>{filtered.map(item => <li key={item.code}><label><input type="checkbox" checked={selected.has(item.code)} disabled={state !== 'ready' || item.status !== 'DRAFT'} onChange={event => toggle(item.code, event.target.checked)} /> <strong>{ua ? item.name_uk : item.name_cs}</strong> · {ua ? item.name_cs : item.name_uk} · {item.status === 'APPROVED' ? (ua ? 'Затверджено' : 'Schváleno') : (ua ? 'На перевірці' : 'Ke kontrole')}</label></li>)}</ul>
    </details>
    <dialog ref={dialog} aria-labelledby="specialization-confirm-title" onCancel={() => setPending(null)} onClose={() => setPending(null)}><h3 id="specialization-confirm-title">{ua ? 'Підтвердити затвердження' : 'Potvrdit schválení'}</h3><p>{ua ? `Затвердити вибрані спеціалізації: ${pending?.length ?? 0}?` : `Schválit vybrané specializace: ${pending?.length ?? 0}?`}</p><div className="crew-actions"><button type="button" onClick={() => dialog.current?.close()}>{ua ? 'СКАСУВАТИ' : 'ZRUŠIT'}</button><button type="button" className="new-project-button" onClick={() => { if (pending) void approve(pending) }}>{ua ? 'ПІДТВЕРДИТИ' : 'POTVRDIT'}</button></div></dialog>
  </section>
}
