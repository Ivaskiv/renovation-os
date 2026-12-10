import { Fragment, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBackdropDismiss } from '../../../shared/ui/useBackdropDismiss'
import type { createClient } from '@supabase/supabase-js'
import { useEffect } from 'react'
import type { DraftRow, Language, RowCosts } from '../types'
import { expectedProfit, hundredths, linkedCostKeys, linkedRowCost, money, rowTotal, sectionSum } from '../utils/estimate'
import { displayUnit, exampleCategoryName, exampleWorkName } from '../fixtures/testEstimateOwner03'
import './EstimateSheet.css'

type Field = 'category' | 'description' | 'rate' | 'quantity' | 'unit'
type Props = {
  rows: DraftRow[]; selectedId?: number | null; language: Language; client: ReturnType<typeof createClient>; tenantId: string
  onChange: (id: number, field: Field, value: string) => void
  onCalculator: (id: number, kind: 'price' | keyof RowCosts) => void
  renderWork: (row: DraftRow, index: number) => ReactNode
  onRemove: (row: DraftRow) => void; onSelect: (id: number) => void; onEdit: (id: number) => void; onAdd: (afterId: number, category: string) => void; onSection: () => void; onRename: (row: DraftRow) => void
}

function CategoryCell({ value, categories, language, label, onChange, createCategory, catalogStatus, retryCatalog }: { value: string; categories: string[]; language: Language; label: string; onChange: (value: string) => void; createCategory: (name: string) => Promise<string>; catalogStatus: 'loading' | 'error' | 'ready'; retryCatalog: () => void }) {
  const ua = language === 'ua'
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0, maxHeight: 0 })
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const panelId = useId()
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      if (!trigger.current || !panel.current) return
      const anchor = trigger.current.getBoundingClientRect()
      const width = Math.min(300, window.innerWidth - 16)
      const height = Math.min(panel.current.scrollHeight, window.innerHeight - 16)
      const top = anchor.bottom + height <= window.innerHeight - 8 ? anchor.bottom : Math.max(8, anchor.top - height)
      setPosition({ left: Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8)), top, width, maxHeight: window.innerHeight - top - 8 })
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus() } }
    const onPointer = (event: PointerEvent) => { const target = event.target as Node; if (!trigger.current?.contains(target) && !panel.current?.contains(target)) setOpen(false) }
    place(); window.addEventListener('resize', place); window.addEventListener('scroll', place, true); document.addEventListener('keydown', onKey, true); document.addEventListener('pointerdown', onPointer, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onPointer, true) }
  }, [open, adding])
  const matches = categories.filter(category => category.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  return <div className="estimate-category-cell"><input aria-label={label} value={value} onChange={event => onChange(event.target.value)} /><button ref={trigger} type="button" className="estimate-category-trigger" aria-label={`${ua ? 'Обрати категорію' : 'Vybrat kategorii'} ${label.split(' ').at(-1)}`} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => { setOpen(!open); setAdding(false); setQuery('') }}>▾</button>{open && createPortal(<div id={panelId} ref={panel} className="estimate-category-menu" style={position}>
    <label>{ua ? 'Пошук категорії' : 'Hledat kategorii'}<input autoFocus type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <p>{ua ? 'Категорії довідника та цього кошторису' : 'Kategorie číselníku a tohoto rozpočtu'}</p>{catalogStatus === 'loading' && <p role="status">{ua ? 'Завантаження категорій…' : 'Načítání kategorií…'}</p>}{catalogStatus === 'error' && <><p role="alert">{ua ? 'Не вдалося завантажити категорії.' : 'Kategorie se nepodařilo načíst.'}</p><button type="button" onClick={retryCatalog}>{ua ? 'ПОВТОРИТИ' : 'OPAKOVAT'}</button></>}
    <div className="estimate-category-results">{matches.map(category => <button type="button" key={category} onClick={() => { onChange(category); setOpen(false); trigger.current?.focus() }}>{category}{category === value && <span aria-label={ua ? 'Обрано' : 'Vybráno'}> ✓</span>}</button>)}{catalogStatus === 'ready' && !matches.length && <p>{ua ? 'Категорій не знайдено.' : 'Žádné kategorie nenalezeny.'}</p>}</div>
    {!adding ? <button type="button" className="estimate-category-add" onClick={() => setAdding(true)}>{ua ? '+ ДОДАТИ ВЛАСНУ КАТЕГОРІЮ' : '+ PŘIDAT VLASTNÍ KATEGORII'}</button> : <div><label>{ua ? 'Назва категорії' : 'Název kategorie'}<input maxLength={256} value={name} onChange={event => { setName(event.target.value); setError(false) }} /></label>{error && <p role="alert">{ua ? 'Не вдалося зберегти категорію. Перевірте назву та спробуйте ще раз.' : 'Kategorii se nepodařilo uložit. Zkontrolujte název a zkuste to znovu.'}</p>}<button type="button" disabled={saving || !name.trim()} onClick={async () => { setSaving(true); setError(false); try { const selected = await createCategory(name); onChange(selected); setOpen(false); setAdding(false); setName(''); trigger.current?.focus() } catch { setError(true) } finally { setSaving(false) } }}>{saving ? (ua ? 'Збереження…' : 'Ukládání…') : (ua ? 'ЗБЕРЕГТИ КАТЕГОРІЮ' : 'ULOŽIT KATEGORII')}</button><button type="button" disabled={saving} onClick={() => { setAdding(false); setName(''); setError(false) }}>{ua ? 'СКАСУВАТИ' : 'ZRUŠIT'}</button></div>}
  </div>, document.body)}</div>
}

const isItem = (row: DraftRow) => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM')
const categoryOf = (row: DraftRow) => row.testGroup ?? row.category ?? row.source?.category ?? ''
const sourceKey = (row: DraftRow) => !row.testGroup && row.source?.groupKey ? JSON.stringify([row.source.sheet, row.source.groupKey]) : ''
type Group = { key: string; section?: DraftRow; items: { row: DraftRow; index: number }[]; subtotal?: DraftRow; review: boolean }
export function groupEstimateRows(rows: DraftRow[]): Group[] {
  const groups: Group[] = []
  let current: Group | undefined
  rows.forEach((row, index) => {
    const key = sourceKey(row)
    if (!isItem(row)) {
      if (row.source?.type === 'SUBTOTAL' || row.kind === 'subtotal') {
        if (current && key && key === (current.items.map(item => sourceKey(item.row)).find(Boolean) ?? (current.section ? sourceKey(current.section) : ''))) current.subtotal = row
        else groups.push({ key: `subtotal:${row.stableId ?? row.id}`, items: [], subtotal: row, review: true })
        current = undefined
      } else {
        current = { key: `section:${row.stableId ?? row.id}`, section: row, items: [], review: !!row.source && !key }
        groups.push(current)
      }
      return
    }
    const previous = current?.items.at(-1)?.row
    const priorKey = current?.items.map(item => sourceKey(item.row)).find(Boolean) ?? (current?.section ? sourceKey(current.section) : '')
    const same = current && (key ? (!priorKey ? current.items.length === 0 && !!current.section : key === priorKey) : (!row.source || row.testGroup) ? (!current.items.length || categoryOf(row) === (previous ? categoryOf(previous) : current.section?.description ?? '')) : !priorKey && !!previous?.source && previous.source.sheet === row.source.sheet && previous.source.category === row.source.category)
    if (!same) {
      current = { key: `row:${row.stableId ?? row.id}`, items: [], review: !!row.source && !key }
      groups.push(current)
    }
    current!.items.push({ row, index })
  })
  return groups
}

export function EstimateSheet({ rows, selectedId, language, client, tenantId, onChange, onCalculator, renderWork, onSelect, onEdit, onAdd, onSection, onRemove }: Props) {
  const ua = language === 'ua'
  const [expanded, setExpanded] = useState<string[]>([])
  const [detailsOpen, setDetailsOpen] = useState(false)
  const detailsDialog = useRef<HTMLDialogElement>(null)
  const closeDetails = () => { detailsDialog.current?.close(); setDetailsOpen(false) }
  const backdrop = useBackdropDismiss(closeDetails)
  useEffect(() => { if (detailsOpen && detailsDialog.current && !detailsDialog.current.open) detailsDialog.current.showModal() }, [detailsOpen, selectedId])
  const [editingUnitId, setEditingUnitId] = useState<number | null>(null)
  const sheet = useRef<HTMLElement>(null)
  const pendingAdd = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (pendingAdd.current === null) return
    const index = rows.findIndex(row => row.id === pendingAdd.current)
    const added = index >= 0 ? rows[index + 1] : undefined
    if (added && !added.source && (!added.kind || added.kind === 'item')) {
      sheet.current?.querySelector<HTMLInputElement>(`tr[data-work-id="${added.id}"] td:first-child input`)?.focus()
      pendingAdd.current = null
    }
  }, [rows])
  const [catalog, setCatalog] = useState<string[]>([])
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'error' | 'ready'>('loading')
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  useEffect(() => { setCatalog([]) }, [client, tenantId])
  useEffect(() => {
    let active = true
    setCatalogStatus('loading')
    void (async () => {
      try {
        const { data, error } = await client.from('estimate_category_dictionary').select('name').or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
        if (error) throw error
        if (active) { setCatalog(previous => [...new Set([...previous, ...(data ?? []).map((entry: { name: string }) => entry.name)])]); setCatalogStatus('ready') }
      } catch { if (active) setCatalogStatus('error') }
    })()
    return () => { active = false }
  }, [client, tenantId, catalogAttempt])
  async function createCategory(name: string) {
    const rpc = client.rpc as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
    const { data, error } = await rpc.call(client, 'create_estimate_category', { p_tenant_id: tenantId, p_name: name })
    const row: unknown = Array.isArray(data) && data.length === 1 ? data[0] : null
    if (error || !row || typeof row !== 'object' || !('name' in row) || typeof row.name !== 'string') throw error ?? new Error('Category unavailable')
    const selected = row.name
    setCatalog(previous => [...new Set([...previous, selected])])
    return selected
  }
  const labels = ua
    ? { title: 'Роботи', grand: 'Разом позиції кошторису', category: 'Категорія', description: 'Вид роботи', rate: 'Ціна за од.', quantity: 'Кільк.', unit: 'Од.', sale: 'Сума кошторису', materials: 'Матеріали', delivery: 'Доставка', labor: 'Праця', other: 'Інші витрати', cost: 'Собівартість', profit: 'Орієнтовний прибуток', margin: 'Маржа', add: '+ РЯДОК', section: '+ РОЗДІЛ', total: 'Разом', subtotal: 'ВСЬОГО', rename: 'Перейменувати розділ', note: '' }
    : { title: 'Práce', grand: 'Celkem položky rozpočtu', category: 'Kategorie', description: 'Druh práce', rate: 'Cena za jedn.', quantity: 'Mn.', unit: 'Jedn.', sale: 'Cena rozpočtu', materials: 'Materiál', delivery: 'Doprava', labor: 'Práce', other: 'Ostatní náklady', cost: 'Náklady', profit: 'Odhadovaný zisk', margin: 'Marže', add: '+ ŘÁDEK', section: '+ ODDÍL', total: 'Celkem', subtotal: 'CELKEM', rename: 'Přejmenovat oddíl', note: 'Částky rozpočtu nejsou potvrzeným výnosem ani platbou.' }
  const selected = rows.find(row => row.id === selectedId && (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  const fields: Field[] = ['description', 'rate', 'quantity', 'unit']
  const display = (value: bigint | null) => value === null ? '—' : money(value)
  const categories = [...new Set([...catalog, ...rows.filter(isItem).flatMap(row => [row.category, row.source?.category]).map(value => value?.trim() ?? '').filter(Boolean)])]
  const groups = groupEstimateRows(rows)
  return <section ref={sheet} className="estimate-work-list estimate-sheet" aria-label={labels.title}>
    <div className="estimate-panel-heading"><h3>{labels.title}</h3><div className="estimate-group-actions"><button type="button" className="details-button" onClick={() => setExpanded(groups.map(group => group.key))}>{ua ? 'Розгорнути всі' : 'Rozbalit vše'}</button><button type="button" className="details-button" onClick={() => setExpanded([])}>{ua ? 'Згорнути всі' : 'Sbalit vše'}</button></div></div>
    <div className="estimate-sheet-scroll" tabIndex={0} role="region" aria-label={labels.title}>
      <table><thead><tr>{fields.map(field => <th scope="col" key={field}>{labels[field]}</th>)}<th scope="col">{labels.sale}</th><th className="estimate-row-action" scope="col" aria-label={ua ? 'Дії' : 'Akce'} /></tr></thead>
        {groups.map(group => {
          const first = group.items[0]?.row
          const subtotalName = group.subtotal?.description.trim() && group.subtotal.description.trim() !== group.subtotal.source?.groupKey ? group.subtotal.description : ''
          const category = first ? (categoryOf(first) || group.section?.description || subtotalName) : (group.section?.description || subtotalName)
          const title = category || (group.section?.description && group.section.description !== group.section.source?.groupKey ? group.section.description : '')
          const closed = !expanded.includes(group.key)
          const anchor = group.items.at(-1)?.row ?? group.section
          return <tbody key={group.key}>
            <tr className="estimate-group-heading"><th colSpan={6} scope="rowgroup"><div className="estimate-group-controls">
              <button type="button" className="estimate-group-toggle" aria-expanded={!closed} aria-label={`${closed ? (ua ? 'Розгорнути' : 'Rozbalit') : (ua ? 'Згорнути' : 'Sbalit')}: ${title || (ua ? 'Розділ потребує перевірки' : 'Oddíl vyžaduje kontrolu')}`} onClick={() => setExpanded(previous => previous.includes(group.key) ? previous.filter(key => key !== group.key) : [...previous, group.key])}>{closed ? '▸' : '▾'} <span>{exampleCategoryName(group.items.map(item => item.row), title, language) || (ua ? 'Розділ потребує перевірки' : 'Oddíl vyžaduje kontrolu')}</span></button>
              {!closed && anchor && <CategoryCell label={`${labels.category} ${first?.source?.row ?? group.section?.id ?? first?.id}`} value={exampleCategoryName(group.items.map(item => item.row), category, language)} categories={categories} language={language} createCategory={createCategory} catalogStatus={catalogStatus} retryCatalog={() => setCatalogAttempt(attempt => attempt + 1)} onChange={value => { if (group.section && !group.section.source) onChange(group.section.id, 'description', value); group.items.forEach(({ row }) => onChange(row.id, 'category', value)) }} />}
              {group.items.length > 0 && <span className="estimate-group-count">{group.items.length} {ua ? 'поз.' : 'pol.'}</span>}{group.review && title && <span className="estimate-group-review">{ua ? 'Розділ потребує перевірки' : 'Oddíl vyžaduje kontrolu'}</span>}
              {group.items.length > 0 && <output className="estimate-group-header-total" aria-label={labels.subtotal}>{display(sectionSum(group.items.map(item => item.row), 'work'))}</output>}
            </div></th></tr>
            {!closed && group.items.map(({ row, index }, groupIndex) => <Fragment key={row.stableId ?? row.id}><tr data-work-id={row.id} onFocus={() => onSelect(row.id)}>{fields.map(field => <td key={field}>{field === 'description' ? <div className="estimate-work-cell"><span className="estimate-row-number" aria-label={`${ua ? 'Рядок' : 'Řádek'} ${groupIndex + 1}`}>{groupIndex + 1}</span>{renderWork(row, index)}</div> : <input aria-label={`${labels[field]} ${row.source?.row ?? index + 1}`} value={field === 'unit' && editingUnitId !== row.id ? displayUnit(row.unit, language) : row[field]} onFocus={() => { if (field === 'unit') setEditingUnitId(row.id) }} onBlur={() => { if (field === 'unit') setEditingUnitId(null) }} inputMode={field === 'rate' || field === 'quantity' ? 'decimal' : undefined} aria-invalid={(field === 'rate' || field === 'quantity') && row[field] !== '' && hundredths(row[field]) === null} onChange={event => onChange(row.id, field, event.target.value)} />}</td>)}<td><button type="button" className="estimate-sheet-calc" aria-label={`${labels.sale}: ${row.description}`} onClick={() => onCalculator(row.id, 'price')}>{display(rowTotal(row, 'work'))}</button><button type="button" className="estimate-material-link" onClick={() => onCalculator(row.id, 'materials')}>{ua ? '+ Матеріали' : '+ Materiál'}</button></td><td className="estimate-row-action"><button type="button" className="estimate-row-edit" title={ua ? 'Деталі роботи' : 'Podrobnosti práce'} aria-label={`${ua ? 'Деталі роботи' : 'Podrobnosti práce'} ${row.description || groupIndex + 1}`} onClick={() => { onSelect(row.id); setDetailsOpen(true) }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" /></svg></button><button type="button" className="estimate-row-remove" title={ua ? 'Видалити рядок' : 'Odstranit řádek'} aria-label={`${ua ? 'Видалити рядок' : 'Odstranit řádek'} ${row.description || groupIndex + 1}`} onClick={() => onRemove(row)}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 4v7m4-7v7" /></svg></button></td></tr>{(row.materialDetail?.items ?? []).map((material, materialIndex) => <tr className="estimate-material-row" key={materialIndex}><td>↳ {labels.materials}: {material.name || '—'}</td><td>{material.price || '—'}</td><td>{material.quantity || '—'}</td><td>{material.unit || '—'}</td><td colSpan={2}><button type="button" onClick={() => onCalculator(row.id, 'materials')}>{ua ? 'Редагувати' : 'Upravit'}</button></td></tr>)}</Fragment>)}
            {!closed && anchor && <tr className="estimate-group-add-row"><td colSpan={6}><button type="button" className="estimate-group-add" aria-label={ua ? 'Додати роботу' : 'Přidat práci'} title={ua ? 'Додати роботу' : 'Přidat práci'} onClick={() => { pendingAdd.current = anchor.id; onAdd(anchor.id, category) }}>+</button></td></tr>}
            {!closed && (group.items.length > 0 || group.subtotal) && <tr className="estimate-group-total"><th colSpan={4} scope="row">{labels.subtotal}</th><td>{group.items.length ? display(sectionSum(group.items.map(item => item.row), 'work')) : '—'}</td><th aria-hidden="true" /></tr>}
          </tbody>
        })}
      </table>
    </div><div className="estimate-sheet-actions"><button type="button" className="details-button" onClick={onSection}>{ua ? '+ КАТЕГОРІЯ' : '+ KATEGORIE'}</button></div>
    {detailsOpen && selected && <dialog {...backdrop} ref={detailsDialog} className="estimate-calc-dialog" aria-labelledby="work-details-title" onCancel={event => { event.preventDefault(); closeDetails() }}>
      <div className="estimate-dialog-heading"><div><h2 id="work-details-title">{ua ? 'Деталі роботи' : 'Podrobnosti práce'}</h2><p>{exampleWorkName(selected, language) || '—'}</p></div><button type="button" className="modal-close" onClick={closeDetails} aria-label={ua ? 'Закрити' : 'Zavřít'} autoFocus><span aria-hidden="true">×</span></button></div>
      <div className="selected-work-cost"><dl><div><dt>{labels.sale}</dt><dd><button type="button" onClick={() => { closeDetails(); onCalculator(selected.id, 'price') }}>{display(rowTotal(selected, 'work'))}</button></dd></div>{linkedCostKeys.map(key => <div key={key}><dt>{labels[key]}</dt><dd><button type="button" aria-label={`${labels[key]}: ${exampleWorkName(selected, language)}`} onClick={() => { closeDetails(); onCalculator(selected.id, key) }}>{display(hundredths(selected.costs?.[key] ?? ''))}</button></dd></div>)}<div><dt>{labels.cost}</dt><dd>{display(linkedRowCost(selected))}</dd></div>{linkedRowCost(selected) !== null && rowTotal(selected, 'work') !== null && <div><dt>{labels.profit}</dt><dd>{display(expectedProfit(rowTotal(selected, 'work'), linkedRowCost(selected)))}</dd></div>}</dl></div>
      <div className="estimate-dialog-actions"><button type="button" className="details-button" onClick={() => { closeDetails(); onEdit(selected.id) }}>{ua ? 'РЕДАГУВАТИ РОБОТУ' : 'UPRAVIT PRÁCI'}</button></div>
    </dialog>}
  </section>
}
