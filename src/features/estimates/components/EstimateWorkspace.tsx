import contextualAssistantIcon from '../../../../references/renovation-ai-assistant-png.png'
import { SaveButton } from '../../../shared/ui/SaveButton'
import { useBackdropDismiss } from '../../../shared/ui/useBackdropDismiss'
import { calculatorCopy } from '../utils/copy'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { createClient } from '@supabase/supabase-js'
import type { CostSection, DraftRow, EstimateTaxMode, Language, MaterialDetail, RowCosts, WorkingEstimate, WorkspaceView, ProjectBriefSummary } from '../types'
import { analysisFinancialSnapshot, appendDraftRow, applyMaterials, applySection, costSections, emptyEstimate, estimateTax, expectedProfit, hundredths, insertWorkAfter, margin, materialCostStatus, materialReviewKey, workCostStatus, workCostReviewKey, materialsTotal, money, newWorkRow, projectForecast, rowTotal, searchWorkCatalog, sectionSum, selectWorkItem, updateRowCost, workNameNeedsTranslation, type SelectableWorkItem } from '../utils/estimate'
import { readWorkingEstimate, saveWorkingEstimate } from '../services/estimate'
import { EstimateSheet } from './EstimateSheet'
import { exampleCostName, exampleSheetRows, exampleWorkName, originalId, populateExampleCosts, populateTestRows, testProjectId } from '../fixtures/testEstimateOwner03'

export function WorkName({ row, index, c, update, select, label, floating = false, items = [], catalogStatus = 'ready', retryCatalog, createItem }: { label?: string; floating?: boolean; row: DraftRow; index: number; c: typeof calculatorCopy.ua; update: (value: string) => void; select: (item: SelectableWorkItem) => void; items?: readonly SelectableWorkItem[]; catalogStatus?: 'loading' | 'error' | 'ready'; retryCatalog?: () => void; createItem?: (name: string, attempt: string) => Promise<SelectableWorkItem> }) {
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [createError, setCreateError] = useState(false)
  const [creating, setCreating] = useState(false)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0, maxHeight: 0 })
  const dropdown = useRef<HTMLDetailsElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const matches = searchWorkCatalog(query, items)
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      if (!dropdown.current || !panel.current || !floating) return
      const anchor = dropdown.current.querySelector('summary')!.getBoundingClientRect()
      const width = Math.min(280, window.innerWidth - 16), height = Math.min(panel.current.scrollHeight, window.innerHeight - 16)
      const top = anchor.bottom + height <= window.innerHeight - 8 ? anchor.bottom : Math.max(8, anchor.top - height)
      setPosition({ left: Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8)), top, width, maxHeight: window.innerHeight - top - 8 })
    }
    place()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && dropdown.current?.open) { event.preventDefault(); event.stopPropagation(); dropdown.current.open = false; dropdown.current.querySelector('summary')?.focus() } }
    const onPointer = (event: PointerEvent) => { const target = event.target as Node; if (!dropdown.current?.contains(target) && !panel.current?.contains(target) && dropdown.current) dropdown.current.open = false }
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true)
    document.addEventListener('keydown', onKey, true); document.addEventListener('pointerdown', onPointer, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onPointer, true) }
  }, [open, floating])
  const ua = c === calculatorCopy.ua
  const menu = <div id={panelId} ref={panel} className={`work-dropdown-panel${floating ? ' work-dropdown-floating' : ''}`} style={floating ? { left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight } : undefined}><label>{c.catalogSearch}<input type="search" value={query} onChange={event => { event.stopPropagation(); setQuery(event.target.value) }} /></label>
    {catalogStatus === 'loading' && <p role="status">{ua ? 'Завантаження…' : 'Načítání…'}</p>}{catalogStatus === 'error' && <><p role="alert">{ua ? 'Не вдалося завантажити каталог.' : 'Katalog se nepodařilo načíst.'}</p><button type="button" onClick={retryCatalog}>{ua ? 'ПОВТОРИТИ' : 'OPAKOVAT'}</button></>}
    <div className="work-dropdown-results">{matches.map(item => <button type="button" key={item.id} onClick={() => { select(item); setQuery(''); if (dropdown.current) dropdown.current.open = false }}><strong>{item.description}</strong><small>{item.unit || c.catalogNoUnit}{item.context ? ` · ${item.context}` : ''}{item.source ? ` · ${item.source}` : ''}</small></button>)}{catalogStatus === 'ready' && matches.length === 0 && <p>{c.catalogEmpty}</p>}</div>
    {createItem && (!adding ? <button type="button" onClick={() => { setName(query); setAdding(true) }}>{c.newWork}</button> : <div><label>{ua ? 'Назва роботи' : 'Název práce'}<input value={name} maxLength={256} onChange={event => setName(event.target.value)} /></label>{name.trim() && searchWorkCatalog(name, items).length > 0 && <div><p>{ua ? 'Можливі збіги:' : 'Možné shody:'}</p>{searchWorkCatalog(name, items).map(item => <button type="button" key={item.id} onClick={() => { select(item); setAdding(false); if (dropdown.current) dropdown.current.open = false }}>{item.description}{item.source ? ` · ${item.source}` : ''}</button>)}</div>}{createError && <p role="alert">{ua ? 'Не вдалося створити роботу. Спробуйте ще раз.' : 'Práci se nepodařilo vytvořit. Zkuste to znovu.'}</p>}<button type="button" disabled={creating || !name.trim()} onClick={async () => { setCreating(true); setCreateError(false); try { const item = await createItem(name.trim(), row.stableId ?? `row:${row.id}`); select(item); setAdding(false); setName(''); if (dropdown.current) dropdown.current.open = false } catch { setCreateError(true) } finally { setCreating(false) } }}>{ua ? 'ЗБЕРЕГТИ РОБОТУ' : 'ULOŽIT PRÁCI'}</button><button type="button" onClick={() => setAdding(false)}>{ua ? 'СКАСУВАТИ' : 'ZRUŠIT'}</button></div>)}
  </div>
  return <div className="work-name"><input aria-label={label ?? `${c.work} ${index + 1}`} aria-controls={panelId} aria-expanded={open} value={row.description} onClick={() => { if (dropdown.current) dropdown.current.open = true }} onChange={event => update(event.target.value)} /><details className="work-dropdown" ref={dropdown} onToggle={event => setOpen(event.currentTarget.open)}><summary aria-label={c.catalogButton} aria-controls={panelId}></summary>{!floating && menu}</details>{open && floating && createPortal(menu, document.body)}</div>
}

export function EstimateSourceSummary({ row, language, source }: { row: DraftRow; language: Language; source: unknown }) {
  if (!row.source) return null
  const previewRows = source && typeof source === 'object' && 'preview' in source && source.preview && typeof source.preview === 'object' && 'rows' in source.preview && Array.isArray(source.preview.rows) ? source.preview.rows : []
  const previewRow: unknown = previewRows.find((entry: unknown) => entry && typeof entry === 'object' && 'number' in entry && entry.number === row.source?.row)
  const review = row.source.type === 'SUBTOTAL' && (!previewRow || typeof previewRow !== 'object' || !('issues' in previewRow) || !Array.isArray(previewRow.issues) || previewRow.issues.includes('reviewType') || previewRow.issues.includes('ambiguousSubtotal'))
  const label = row.description || row.source.category || (row.source.type === 'TOTAL' ? (language === 'ua' ? 'Підсумок джерела' : 'Součet zdroje') : (language === 'ua' ? 'Проміжний підсумок' : 'Mezisoučet'))
  const amount = hundredths(row.source.total)
  return <tr className="estimate-section-row"><td className="estimate-section-number">{row.source.row}</td><td colSpan={14}><strong>{label}</strong><span className="estimate-section-source"> · {row.source.sheet}{review && (language === 'ua' ? ' · Потребує перевірки' : ' · Vyžaduje kontrolu')}</span>{amount !== null && amount !== 0n && <span className="estimate-section-amount">{money(amount)}</span>}</td></tr>
}

export type CalculatorDialogKind = 'price' | keyof RowCosts
export function CalculatorDialogActions({ language, canApply, onCancel, onApply }: { language: Language; canApply: boolean; onCancel: () => void; onApply: () => void }) {
  return <div className="estimate-dialog-actions"><button type="button" className="details-button" onClick={onCancel}>{language === 'ua' ? 'СКАСУВАТИ' : 'ZRUŠIT'}</button><button type="button" className="new-project-button" disabled={!canApply} onClick={onApply}>{language === 'ua' ? 'ЗАСТОСУВАТИ' : 'POUŽÍT'}</button></div>
}
export function CalculatorDialog({ row, kind, language, onCancel, onApply, focusMaterial = false }: { row: DraftRow; kind: CalculatorDialogKind; language: Language; focusMaterial?: boolean; onCancel: () => void; onApply: (values: { rate: string; quantity: string; cost: string; materialDetail: MaterialDetail; materialPayer: '' | 'contractor' | 'client' }) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useBackdropDismiss(onCancel)
  const [rate, setRate] = useState(row.rate)
  const [quantity, setQuantity] = useState(row.quantity)
  const [cost, setCost] = useState(kind === 'price' ? '' : kind === 'materials' ? row.materialDetail?.manual ?? row.costs?.materials ?? '' : row.costs?.[kind] ?? '')
  const [materialPayer, setMaterialPayer] = useState<'' | 'contractor' | 'client'>(row.materialPayer ?? '')
  const [materialDetail, setMaterialDetail] = useState<MaterialDetail>(() => ({ items: row.materialDetail?.items.map(item => ({ ...item })) ?? [], waste: row.materialDetail?.waste ?? '' }))
  const ua = language === 'ua'
  const titles = ua ? { price: 'Ціна клієнту', materials: 'Матеріали', delivery: 'Доставка матеріалів', labor: 'Оплата праці', other: 'Інші витрати' } : { price: 'Cena pro zákazníka', materials: 'Materiály', delivery: 'Doprava materiálu', labor: 'Náklady na práci', other: 'Ostatní náklady' }
  const fields = ua ? { materials: ['Позиція', 'Кількість', 'Ціна за одиницю', 'Запас / відходи, %'], delivery: ['Відстань в один бік, км', 'Обсяг матеріалу', 'Вантажопідйомність', 'Рейси', 'Витрата пального', 'Ціна пального', 'Амортизація', 'Дорожні збори', 'Час завантаження', 'Оплата водія'], labor: ['Працівник', 'Ставка, Kč/год', 'Години'], other: ['Опис витрати'] } : { materials: ['Položka', 'Množství', 'Cena za jednotku', 'Rezerva / odpad, %'], delivery: ['Vzdálenost jedním směrem, km', 'Objem materiálu', 'Nosnost', 'Počet jízd', 'Spotřeba paliva', 'Cena paliva', 'Amortizace', 'Silniční poplatky', 'Čas nakládky', 'Odměna řidiče'], labor: ['Pracovník', 'Sazba, Kč/hod', 'Hodiny'], other: ['Popis nákladu'] }
  const valid = (value: string) => value === '' || hundredths(value) !== null
  const calculatedMaterials = materialsTotal(materialDetail)
  const canApply = kind === 'price' ? valid(rate) && valid(quantity) : kind === 'materials' ? valid(cost) && valid(materialDetail.waste) && materialDetail.items.every(item => valid(item.quantity) && valid(item.price)) && (!materialDetail.items.length || calculatedMaterials !== null) : valid(cost)
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    if (focusMaterial && kind === 'materials') (element?.querySelector<HTMLElement>(!row.materialPayer ? 'select' : '[data-material-amount]:not(:disabled)') ?? element?.querySelector<HTMLElement>('.material-table input'))?.focus()
    return () => { if (element?.open) element.close() }
  }, [])
  return <dialog {...backdrop} ref={dialog} className="estimate-calc-dialog" aria-labelledby="estimate-calc-title" aria-describedby="estimate-calc-row" onChange={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); onCancel() }}>
    <div className="estimate-dialog-heading"><div><h2 id="estimate-calc-title">{titles[kind]}</h2><p id="estimate-calc-row">{row.description || (ua ? 'Без назви' : 'Bez názvu')}{row.source && ` · ${row.source.sheet} · ${row.source.row}`}</p></div><button type="button" className="modal-close" onClick={onCancel} aria-label={ua ? 'Закрити' : 'Zavřít'} autoFocus><span aria-hidden="true">×</span></button></div>
    {kind === 'materials' ? <><label>{ua ? 'Хто оплачує матеріали' : 'Kdo platí materiál'}<select value={materialPayer} onChange={event => setMaterialPayer(event.target.value as '' | 'contractor' | 'client')}><option value="">{ua ? 'Не визначено' : 'Neurčeno'}</option><option value="contractor">{ua ? 'Підрядник' : 'Dodavatel'}</option><option value="client">{ua ? 'Замовник' : 'Zákazník'}</option></select></label><div className="material-table-wrap"><table className="material-table"><thead><tr>{(ua ? ['Позиція', 'Кількість', 'Одиниця', 'Ціна за одиницю, Kč', ''] : ['Položka', 'Množství', 'Jednotka', 'Cena za jednotku, Kč', '']).map((label, index) => <th scope="col" key={index}>{label}</th>)}</tr></thead><tbody>{materialDetail.items.map((item, index) => <tr key={index}>{(['name', 'quantity', 'unit', 'price'] as const).map((field, fieldIndex) => <td key={field} data-label={(ua ? ['Позиція', 'Кількість', 'Одиниця', 'Ціна за одиницю, Kč'] : ['Položka', 'Množství', 'Jednotka', 'Cena za jednotku, Kč'])[fieldIndex]}><input aria-label={`${(ua ? ['Позиція', 'Кількість', 'Одиниця', 'Ціна за одиницю, Kč'] : ['Položka', 'Množství', 'Jednotka', 'Cena za jednotku, Kč'])[fieldIndex]} ${index + 1}`} value={item[field]} inputMode={field === 'quantity' || field === 'price' ? 'decimal' : undefined} onChange={event => { const value = event.target.value; setMaterialDetail(previous => ({ ...previous, items: previous.items.map((entry, i) => i === index ? { ...entry, [field]: value } : entry) })) }} /></td>)}<td><button type="button" className="details-button" aria-label={`${ua ? 'Видалити' : 'Odstranit'} ${index + 1}`} onClick={() => setMaterialDetail(previous => ({ ...previous, items: previous.items.filter((_, i) => i !== index) }))}>×</button></td></tr>)}</tbody></table></div><button type="button" className="details-button" onClick={() => setMaterialDetail(previous => ({ ...previous, items: [...previous.items, { name: '', quantity: '', unit: '', price: '' }] }))}>{ua ? '+ ПОЗИЦІЯ' : '+ POLOŽKA'}</button><div className="estimate-dialog-fields"><label>{ua ? 'Запас / відходи, %' : 'Rezerva / odpad, %'}<input inputMode="decimal" value={materialDetail.waste} onChange={event => setMaterialDetail(previous => ({ ...previous, waste: event.target.value }))} aria-invalid={!valid(materialDetail.waste)} /></label><label>{ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč'}<input data-material-amount inputMode="decimal" value={cost} disabled={materialDetail.items.length > 0} onChange={event => setCost(event.target.value)} aria-invalid={!valid(cost)} /></label></div><p>{materialDetail.items.length ? calculatedMaterials === null ? (ua ? 'НЕПОВНО: заповніть усі поля; сума має бути точною до гелера.' : 'NEÚPLNÉ: vyplňte všechna pole; částka musí být přesná na haléř.') : money(calculatedMaterials) : (ua ? 'Сума матеріалів: ' : 'Materiály: ') + (hundredths(cost) === null ? (ua ? 'НЕПОВНО' : 'NEÚPLNÉ') : money(hundredths(cost)!))}</p></> : kind === 'price' ? <div className="estimate-dialog-fields"><label>{ua ? 'Ціна за одиницю, Kč' : 'Cena za jednotku, Kč'}<input inputMode="decimal" value={rate} onChange={event => setRate(event.target.value)} aria-invalid={!valid(rate)} /></label><label>{ua ? 'Кількість' : 'Množství'}<input inputMode="decimal" value={quantity} onChange={event => setQuantity(event.target.value)} aria-invalid={!valid(quantity)} /></label></div> : <><p className="estimate-dialog-note">{ua ? 'Детальні позиції поки недоступні. Можна вказати загальну суму для цього рядка.' : 'Podrobné položky zatím nejsou dostupné. Pro tento řádek lze zadat celkovou částku.'}</p><div className="estimate-dialog-fields">{fields[kind].map(label => <label key={label}>{label}<input disabled placeholder={ua ? 'Недоступно' : 'Nedostupné'} /></label>)}<label>{ua ? 'Сума вручну, Kč' : 'Částka ručně, Kč'}<input inputMode="decimal" value={cost} onChange={event => setCost(event.target.value)} aria-invalid={!valid(cost)} /></label></div></>}
    <div className="estimate-dialog-result"><span>{ua ? 'Поточне значення' : 'Aktuální hodnota'}</span><strong>{kind === 'price' ? (rowTotal(row, 'work') === null ? (ua ? 'Немає даних' : 'Bez údajů') : money(rowTotal(row, 'work')!)) : (hundredths(row.costs?.[kind] ?? '') === null ? (ua ? 'Немає даних' : 'Bez údajů') : money(hundredths(row.costs?.[kind] ?? '')!))}</strong></div>
    <CalculatorDialogActions language={language} canApply={canApply} onCancel={onCancel} onApply={() => onApply({ rate, quantity, cost, materialDetail, materialPayer })} />
  </dialog>
}

export function SectionDialog({ name, language, onCancel, onApply }: { name: string; language: Language; onCancel: () => void; onApply: (name: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useBackdropDismiss(onCancel)
  const [value, setValue] = useState(name)
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); return () => { if (element?.open) element.close() } }, [])
  return <dialog {...backdrop} ref={dialog} className="estimate-calc-dialog" aria-labelledby="section-dialog-title" onChange={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); onCancel() }}>
    <h2 id="section-dialog-title">{language === 'ua' ? 'Назва розділу' : 'Název oddílu'}</h2>
    <div className="estimate-dialog-fields"><label>{language === 'ua' ? 'Назва' : 'Název'}<input autoFocus value={value} onChange={event => setValue(event.target.value)} /></label></div>
    <CalculatorDialogActions language={language} canApply={!!value.trim()} onCancel={onCancel} onApply={() => onApply(value.trim())} />
  </dialog>
}

export function WorkDialog({ row, language, onCancel, onApply, items, catalogStatus, retryCatalog, createItem }: { row: DraftRow; language: Language; onCancel: () => void; onApply: (values: { description: string; category: string; unit: string; quantity: string; rate: string; catalogItemId?: string }) => void; items: readonly SelectableWorkItem[]; catalogStatus: 'loading' | 'error' | 'ready'; retryCatalog: () => void; createItem: (name: string, attempt: string) => Promise<SelectableWorkItem> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useBackdropDismiss(onCancel)
  const [description, setDescription] = useState(row.description)
  const [catalogItemId, setCatalogItemId] = useState(row.catalogItemId)
  const [category, setCategory] = useState(row.category ?? row.source?.category ?? '')
  const [unit, setUnit] = useState(row.unit)
  const [quantity, setQuantity] = useState(row.quantity)
  const [rate, setRate] = useState(row.rate)
  const c = calculatorCopy[language]
  const valid = (value: string) => value === '' || hundredths(value) !== null
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  return <dialog {...backdrop} ref={dialog} className="estimate-calc-dialog work-edit-dialog" aria-labelledby="work-edit-title" onChange={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); onCancel() }}>
    <div className="estimate-dialog-heading"><h2 id="work-edit-title">{language === 'ua' ? 'Робота' : 'Práce'}</h2><button type="button" className="modal-close" onClick={onCancel} aria-label={language === 'ua' ? 'Закрити' : 'Zavřít'}><span aria-hidden="true">×</span></button></div>
    <div className="estimate-dialog-fields"><div className="work-edit-description"><span>{c.description}</span><WorkName row={{ ...row, description }} index={row.id} c={c} items={items} catalogStatus={catalogStatus} retryCatalog={retryCatalog} createItem={createItem} update={value => { setDescription(value); setCatalogItemId(undefined) }} select={item => { const selected = selectWorkItem([{ ...row, description, unit }], row.id, item)[0]; setDescription(selected.description); setUnit(selected.unit); setCatalogItemId(item.id) }} /></div><label>{language === 'ua' ? 'Категорія' : 'Kategorie'}<input value={category} onChange={event => setCategory(event.target.value)} /></label><label>{c.unit}<input value={unit} onChange={event => setUnit(event.target.value)} /></label><label>{c.quantity}<input inputMode="decimal" value={quantity} onChange={event => setQuantity(event.target.value)} aria-invalid={!valid(quantity)} /></label><label>{c.unitPrice}<input inputMode="decimal" value={rate} onChange={event => setRate(event.target.value)} aria-invalid={!valid(rate)} /></label></div>
    <CalculatorDialogActions language={language} canApply={valid(quantity) && valid(rate)} onCancel={onCancel} onApply={() => onApply({ description, category, unit, quantity, rate, catalogItemId })} />
  </dialog>
}

export function InvoicePreview({ language, projectName, customerName, companyName, rows, taxMode = null }: { taxMode?: EstimateTaxMode | null; language: Language; projectName: string; customerName: string | null; companyName: string; rows: DraftRow[] }) {
  const [excluded, setExcluded] = useState<number[]>([])
  const t = language === 'ua' ? { title: 'Фактура клієнту', draft: 'Чернетка · дані з кошторису, не підтверджений рахунок', issuer: 'Постачальник', customer: 'Замовник', address: 'Адреса', taxId: 'IČO / DIČ', number: 'Номер фактури', issued: 'Дата видачі', due: 'Сплатити до', payment: 'Платіжні реквізити', include: 'Включити', description: 'Опис', quantity: 'Кількість', unit: 'Од.', price: 'Ціна за од.', total: 'Сума', subtotal: 'Разом без ПДВ', vat: 'ПДВ', grand: 'Загальна вартість', missing: 'Не вказано', noRows: 'Немає позицій кошторису.', preview: 'ПЕРЕГЛЯД PDF', download: 'ЗАВАНТАЖИТИ PDF', send: 'НАДІСЛАТИ', unavailable: 'Поки недоступно', incomplete: 'Не визначено' } : { title: 'Faktura zákazníkovi', draft: 'Návrh · údaje z rozpočtu, nejde o potvrzenou fakturu', issuer: 'Dodavatel', customer: 'Odběratel', address: 'Adresa', taxId: 'IČO / DIČ', number: 'Číslo faktury', issued: 'Datum vystavení', due: 'Splatnost', payment: 'Platební údaje', include: 'Zahrnout', description: 'Popis', quantity: 'Množství', unit: 'Jedn.', price: 'Cena za jedn.', total: 'Celkem', subtotal: 'Celkem bez DPH', vat: 'DPH', grand: 'Cena celkem', missing: 'Neuvedeno', noRows: 'Žádné položky rozpočtu.', preview: 'NÁHLED PDF', download: 'STÁHNOUT PDF', send: 'ODESLAT', unavailable: 'Zatím nedostupné', incomplete: 'Neurčeno' }
  const items = rows.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  const selected = items.filter(row => !excluded.includes(row.id))
  const subtotal = sectionSum(selected, 'work')
  const invoiceTax = estimateTax(subtotal, taxMode)
  return <section className="invoice-view" aria-label={t.title}>
    <header className="invoice-header"><div><h2>{t.title}</h2><p>{projectName}</p><small>{t.draft}</small></div><div className="invoice-actions"><button type="button" disabled title={t.unavailable}>{t.preview}</button><button type="button" disabled title={t.unavailable}>{t.download}</button><button type="button" disabled title={t.unavailable}>{t.send}</button></div></header>
    <div className="invoice-details"><section><h3>{t.issuer}</h3><strong>{companyName}</strong><p>{t.address}: {t.missing}</p><p>{t.taxId}: {t.missing}</p></section><section><h3>{t.customer}</h3><strong>{customerName || t.missing}</strong><p>{t.address}: {t.missing}</p><p>{t.taxId}: {t.missing}</p></section><section><h3>{t.number}</h3><p>{t.missing}</p><p>{t.issued}: {t.missing}</p><p>{t.due}: {t.missing}</p></section><section><h3>{t.payment}</h3><p>{t.missing}</p></section></div>
    <div className="invoice-table-wrap" tabIndex={0}><table className="invoice-table"><thead><tr><th scope="col">{t.include}</th><th scope="col">{t.description}</th><th scope="col">{t.quantity}</th><th scope="col">{t.unit}</th><th scope="col">{t.price}</th><th scope="col">{t.total}</th></tr></thead><tbody>{items.map(row => { const amount = rowTotal(row, 'work'), rate = hundredths(row.rate); return <tr key={row.stableId ?? row.id}><td><input type="checkbox" checked={!excluded.includes(row.id)} aria-label={`${t.include}: ${row.description || t.missing}`} onChange={event => { const checked = event.target.checked; setExcluded(previous => checked ? previous.filter(id => id !== row.id) : [...previous, row.id]) }} /></td><td>{row.description || t.missing}{workNameNeedsTranslation(row, language) && <small> · Переклад не перевірено · оригінальний опис</small>}</td><td>{row.quantity || t.missing}</td><td>{row.unit || t.missing}</td><td>{rate === null || amount === null ? t.incomplete : money(rate)}</td><td>{amount === null ? t.incomplete : money(amount)}</td></tr> })}</tbody></table></div>{items.length === 0 && <p>{t.noRows}</p>}
    <div className="invoice-totals">{subtotal !== null && <><div><span>{t.subtotal}</span><strong>{money(subtotal)}</strong></div>{taxMode && <>{invoiceTax !== null ? <div><span>{t.vat}</span><strong>{money(invoiceTax)}</strong></div> : <div><span>{taxMode === 'NON_PAYER' ? (language === 'ua' ? 'Не платник ПДВ' : 'Neplátce DPH') : (language === 'ua' ? 'PDP / податок сплачує замовник' : 'PDP / daň odvede zákazník')}</span></div>}<div><span>{t.grand}</span><strong>{money(subtotal + (invoiceTax ?? 0n))}</strong></div></>}</>}</div>
  </section>
}

export type EstimateAnalysisRequest = { projectId: string; revision: number; dirty: boolean; rows: { id: string; name: string }[]; financial: ReturnType<typeof analysisFinancialSnapshot>; origin: HTMLButtonElement | null; reviewRows: { id: string; name: string }[]; openNext: (target: string, rowId?: string) => void }

export type EstimateLeaveGuard = (continueLeaving: () => void) => boolean

export function Calculator({ onEstimateAnalysis, stickySaveTarget, registerLeaveGuard, language, client, tenantId, projectId, projectName, customerName, companyName, workspaceView, onStepHelp, customerBudget, preparationTarget, checksTarget, onWorkspaceView }: { onEstimateAnalysis?: (request: EstimateAnalysisRequest) => void; stickySaveTarget?: HTMLElement | null; registerLeaveGuard?: (guard: EstimateLeaveGuard | null) => void; readinessTarget?: HTMLElement | null; checksTarget?: HTMLElement | null; onWorkspaceView?: (view: WorkspaceView) => void; preparationTarget?: HTMLElement | null; customerBudget?: ({ amount: string; currency: string } & Partial<ProjectBriefSummary>) | null; onStepHelp?: (title: string, description: string, origin: HTMLButtonElement, context: { projectId: string; checkId: number; status: 'done' | 'current' | 'pending' }) => void; language: Language; client: ReturnType<typeof createClient>; tenantId: string; projectId: string; projectName: string; customerName: string | null; companyName: string; workspaceView: WorkspaceView }) {
  const c = calculatorCopy[language]
  const [checksOpen, setChecksOpen] = useState(false)
  const [estimateOpen, setEstimateOpen] = useState(true)
  const [summaryOpen, setSummaryOpen] = useState(true)
  const estimateBodyId = useId()
  const summaryBodyId = useId()
  const nextId = useRef(0)
  const newWorkIds = useRef(new Set<number>())
  const generation = useRef(0)
  const editVersion = useRef(0)
  const saving = useRef(false)
  const [modal, setModal] = useState<{ rowId: number; kind: CalculatorDialogKind | 'work'; focusMaterial?: boolean; newRow?: DraftRow; afterId?: number | null } | null>(null)
  const [dismissedHelpTip, setDismissedHelpTip] = useState<number | null>(null)
  const [simulationTarget, setSimulationTarget] = useState('25')
  useEffect(() => {
    const onOutsideInteraction = (event: Event) => {
      if (event.target instanceof Node) {
        window.document.querySelectorAll<HTMLDetailsElement>('details.financial-hint[open]').forEach(details => {
          if (!details.contains(event.target as Node)) details.open = false
        })
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const hint = window.document.querySelector<HTMLDetailsElement>('details.financial-hint[open]')
      if (event.key === 'Escape' && hint) {
        event.preventDefault()
        event.stopPropagation()
        hint.open = false
        hint.querySelector<HTMLElement>('summary')?.focus()
      }
    }
    window.document.addEventListener('pointerdown', onOutsideInteraction, true)
    window.document.addEventListener('click', onOutsideInteraction, true)
    window.document.addEventListener('keydown', onKeyDown, true)
    return () => { window.document.removeEventListener('pointerdown', onOutsideInteraction, true); window.document.removeEventListener('click', onOutsideInteraction, true); window.document.removeEventListener('keydown', onKeyDown, true) }
  }, [])
  const financialSettings = useRef<HTMLDetailsElement>(null)
  const [forecastOpen, setForecastOpen] = useState(false)
  const forecastBackdrop = useBackdropDismiss(() => setForecastOpen(false))
  const forecastDialog = useRef<HTMLDialogElement>(null)
  const [forecastInputs, setForecastInputs] = useState<Record<string, string>>({})
  const [materialsReview, setMaterialsReview] = useState('')
  const [costReviews, setCostReviews] = useState<Record<string, string>>({})
  const [forecastDraft, setForecastDraft] = useState<Record<string, string>>({})
  const [forecastSection, setForecastSection] = useState<CostSection>('materials')
  function openForecast() { setForecastDraft({ ...forecastInputs }); setForecastSection('materials'); setForecastOpen(true) }
  const forecastFocus = useRef<string | null>(null)
  useEffect(() => { if (forecastOpen) { forecastDialog.current?.showModal(); if (forecastFocus.current) { const field = forecastFocus.current; forecastFocus.current = null; forecastDialog.current?.querySelector<HTMLInputElement>(`[data-forecast-key="${field}"]`)?.focus() } } }, [forecastOpen])
  const [selectedRowId, setSelectedRowId] = useState<number | null>(null)
  const [openCostSections, setOpenCostSections] = useState<CostSection[]>([])
  const costSectionsId = useId()
  const materialReviewButton = useRef<HTMLButtonElement>(null)
  const [sectionEditor, setSectionEditor] = useState<{ id: number | null; name: string } | null>(null)
  const [catalogItems, setCatalogItems] = useState<SelectableWorkItem[]>([])
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'error' | 'ready'>('loading')
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setCatalogItems([]); setCatalogStatus('loading')
    const query = client.from('estimate_work_catalog').select('id,tenant_id,name,unit,context,source').or(`tenant_id.is.null,tenant_id.eq.${tenantId}`) as unknown as PromiseLike<{ data: { id: string; name: string; unit: string | null; context: string | null; source: string | null }[] | null; error: unknown }>
    query.then(({ data, error }) => {
      if (!active) return
      if (error) { setCatalogStatus('error'); return }
      setCatalogItems(previous => [...(data ?? []).map(item => ({ id: item.id, description: item.name, unit: item.unit ?? undefined, context: item.context ?? undefined, source: item.source ?? undefined })), ...previous.filter(item => !(data ?? []).some(entry => entry.id === item.id))]); setCatalogStatus('ready')
    }, () => { if (active) setCatalogStatus('error') })
    return () => { active = false }
  }, [client, tenantId, catalogAttempt])
  const retryCatalog = () => setCatalogAttempt(value => value + 1)
  async function createItem(name: string, attempt: string): Promise<SelectableWorkItem> {
    const storageKey = `estimate-work-create:${tenantId}:${projectId}:${attempt}`
    const raw = localStorage.getItem(storageKey)
    let pending: { name: string; key: string } | undefined
    try { pending = raw ? JSON.parse(raw) : undefined } catch { pending = undefined }
    if (!pending || pending.name !== name || typeof pending.key !== 'string') { pending = { name, key: crypto.randomUUID() }; localStorage.setItem(storageKey, JSON.stringify(pending)) }
    const rpc = client.rpc as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
    const { data, error } = await rpc.call(client, 'create_tenant_estimate_work_item', { p_tenant_id: tenantId, p_name: name, p_creation_key: pending.key })
    if (error) throw error
    const result = Array.isArray(data) && data.length === 1 ? data[0] : null
    if (!result || typeof result.id !== 'string' || result.tenant_id !== tenantId || result.name !== name) throw new Error('Create unconfirmed')
    const lookup = client.from('estimate_work_catalog').select('id,tenant_id,name').eq('id', result.id).eq('tenant_id', tenantId).maybeSingle() as unknown as PromiseLike<{ data: { id: string; tenant_id: string; name: string } | null; error: unknown }>
    const confirmed = await lookup
    if (confirmed.error || !confirmed.data || confirmed.data.id !== result.id || confirmed.data.tenant_id !== tenantId || confirmed.data.name !== name) throw new Error('Refetch unconfirmed')
    const item: SelectableWorkItem = { id: confirmed.data.id, description: confirmed.data.name }
    localStorage.removeItem(storageKey)
    setCatalogItems(previous => [...previous.filter(entry => entry.id !== item.id), item])
    return item
  }
  const [reload, setReload] = useState(0)
  const [revision, setRevision] = useState(0)
  const [estimateVersion, setEstimateVersion] = useState<number | null>(null)
  const [document, setDocument] = useState<WorkingEstimate>(() => emptyEstimate())
  const [status, setStatus] = useState<'loading' | 'loadError' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('loading')
  const [saveToast, setSaveToast] = useState(false)
  const [leaveAction, setLeaveAction] = useState<(() => void) | null>(null)
  const leaveDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (leaveAction) leaveDialog.current?.showModal() }, [leaveAction])
  useEffect(() => {
    if (!['dirty', 'saving', 'error', 'conflict'].includes(status)) return
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [status])
  useEffect(() => {
    if (!saveToast) return
    const timer = window.setTimeout(() => setSaveToast(false), 4000)
    return () => window.clearTimeout(timer)
  }, [saveToast])
  const [taxMode, setTaxMode] = useState<EstimateTaxMode | null>(null)
  const [taxSelectorOpen, setTaxSelectorOpen] = useState(false)
  useEffect(() => {
    if (status === 'saved') { setTaxMode(document.taxMode ?? null); setTaxSelectorOpen(!!document.taxMode) }
  }, [status, document])
  const [contractPrice, setContractPrice] = useState('')
  const [priceUndo, setPriceUndo] = useState<string | null>(null)
  const [rows, setRows] = useState<Record<CostSection, DraftRow[]>>({ work: [], labor: [], materials: [], transport: [], other: [] })
  useLayoutEffect(() => {
    setCostReviews(previous => {
      const current = Object.fromEntries(Object.entries(previous).filter(([section, key]) => (section === 'transport' || section === 'labor' || section === 'other') && key === workCostReviewKey(rows, section)))
      return Object.keys(current).length === Object.keys(previous).length ? previous : current
    })
  }, [rows])
  const groups: CostSection[] = ['materials', 'transport', 'labor', 'other']
  useEffect(() => {
    const tracker = generation
    const current = ++tracker.current
    readWorkingEstimate(client, tenantId, projectId).then(result => {
      if (generation.current !== current) return
      setDocument(result.document); setMaterialsReview(typeof result.document.materialsReview === 'string' ? result.document.materialsReview : ''); setCostReviews(result.document.costReviews && typeof result.document.costReviews === 'object' && !Array.isArray(result.document.costReviews) ? Object.fromEntries(Object.entries(result.document.costReviews).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {}); setTaxMode(result.document.taxMode ?? null); setTaxSelectorOpen(!!result.document.taxMode); setForecastInputs(result.document.costForecast && typeof result.document.costForecast === 'object' && !Array.isArray(result.document.costForecast) ? Object.fromEntries(Object.entries(result.document.costForecast).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {}); setRows(result.document.rows); setContractPrice(result.document.contractPrice); setPriceUndo(null); setRevision(result.revision); setEstimateVersion(result.estimateVersion)
      nextId.current = Math.max(-1, ...costSections.flatMap(section => result.document.rows[section].map(row => row.id))) + 1
      newWorkIds.current.clear(); editVersion.current = 0; setStatus(result.revision ? 'saved' : 'dirty')
    }).catch(() => { if (generation.current === current) setStatus('loadError') })
    return () => { tracker.current++ }
  }, [client, tenantId, projectId, reload])
  function markDirty() { setSaveToast(false); editVersion.current++; setStatus(previous => previous === 'conflict' ? previous : saving.current ? 'saving' : 'dirty') }
  async function save() {
    if (status === 'saved' && !saving.current) return true
    if (saving.current || status === 'conflict' || estimateVersion === null) return false
    saving.current = true
    const current = generation.current, edits = editVersion.current
    const snapshot = { ...document, contractPrice, rows, costForecast: forecastInputs, materialsReview, costReviews, taxMode }
    setStatus('saving')
    try {
      const updated = await saveWorkingEstimate(client, tenantId, projectId, revision, snapshot, estimateVersion)
      if (generation.current !== current) return false
      snapshot.rows.work.forEach(row => newWorkIds.current.delete(row.id)); setRevision(updated); setDocument(snapshot); setStatus(editVersion.current === edits ? 'saved' : 'dirty'); setSaveToast(true)
      return editVersion.current === edits
    } catch (error) {
      if (generation.current === current) setStatus(error && typeof error === 'object' && 'code' in error && error.code === '40001' ? 'conflict' : 'error')
      return false
    } finally { saving.current = false }
  }
  useLayoutEffect(() => {
    if (!registerLeaveGuard) return
    const guard: EstimateLeaveGuard = continueLeaving => {
      if (leaveAction) return false
      if (!saving.current && !['dirty', 'saving', 'error', 'conflict'].includes(status)) { continueLeaving(); return true }
      setLeaveAction(() => continueLeaving)
      return false
    }
    registerLeaveGuard(guard)
    return () => registerLeaveGuard(null)
  })
  function discardAndLeave() {
    if (saving.current || !leaveAction) return
    setRows(document.rows); setContractPrice(document.contractPrice); setMaterialsReview(typeof document.materialsReview === 'string' ? document.materialsReview : ''); setCostReviews(document.costReviews && typeof document.costReviews === 'object' && !Array.isArray(document.costReviews) ? Object.fromEntries(Object.entries(document.costReviews).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {}); setPriceUndo(null)
    setForecastInputs(document.costForecast && typeof document.costForecast === 'object' && !Array.isArray(document.costForecast) ? Object.fromEntries(Object.entries(document.costForecast).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {})
    newWorkIds.current.clear(); editVersion.current = 0; setSaveToast(false)
    if (status === 'conflict') { setStatus('loading'); setReload(value => value + 1) } else setStatus('saved')
    const next = leaveAction; setLeaveAction(null); next()
  }
  async function saveAndLeave() {
    if (!leaveAction || !(await save())) return
    const next = leaveAction; setLeaveAction(null); next()
  }
  function update(section: CostSection, id: number, field: keyof DraftRow, value: string) {
    markDirty()
    setRows(previous => ({ ...previous, [section]: previous[section].map(row => row.id === id ? (field === 'description' && value !== row.description ? { ...row, [field]: value, catalogItemId: undefined } : { ...row, [field]: value, ...(field === 'category' ? { testGroup: undefined } : {}) }) : row) }))
  }
  function updateCost(id: number, key: keyof RowCosts, value: string) {
    setRows(previous => ({ ...previous, work: updateRowCost(previous.work, id, key, value) }))
  }
  function add(section: CostSection, item?: { description: string; unit: string }) {
    markDirty()
    const id = nextId.current++
    setRows(previous => ({ ...previous, [section]: appendDraftRow(previous[section], id, item) }))
  }
  function populateTestEstimate() {
    if (projectId !== testProjectId) return
    if (!rows.work.some(row => row.stableId === originalId)) { window.alert(language === 'ua' ? 'Оригінальний рядок не знайдено. Чернетку не змінено.' : 'Původní položka nebyla nalezena. Koncept nebyl změněn.'); return }
    const ids = Array.from({ length: 22 }, () => nextId.current++)
    const populate = (previous: typeof rows) => {
      let index = 0
      const work = populateTestRows(previous.work, () => ids[index++])
      if (!work) return previous
      return populateExampleCosts({ ...previous, work }, projectId, () => ids[index++])
    }
    const example = populate(rows)
    const pristineCosts = (['materials', 'labor', 'transport', 'other'] as const).every(section => rows[section].length === 0 && example[section].length > 0)
    const initializeForecast = pristineCosts && ['equipment', 'subcontracting', 'overhead', 'reserve'].every(key => !(forecastInputs[key] ?? '').trim())
    const changed = example.work !== rows.work || (['materials', 'labor', 'transport', 'other'] as const).some(section => example[section] !== rows[section]) || !contractPrice.trim() || initializeForecast
    if (!changed) return
    setRows(previous => populate(previous))
    if (!contractPrice.trim()) setContractPrice(previous => previous.trim() ? previous : '250000')
    if (initializeForecast) setForecastInputs(previous => ['equipment', 'subcontracting', 'overhead', 'reserve'].every(key => !(previous[key] ?? '').trim()) ? { ...previous, equipment: '0', subcontracting: '0', overhead: '0', reserve: '0' } : previous)
    markDirty()
  }
  const sum = (section: CostSection, contractorOnly = false) => sectionSum(rows[section], section, contractorOnly)
  const workTotal = sum('work')
  const taxAmount = estimateTax(workTotal, taxMode)
  const price = hundredths(contractPrice)
  const display = (value: bigint | null) => value === null ? c.empty : money(value)
  const summaryDisplay = (value: bigint | null) => value === null ? '—' : money(value)
  const responsible = (value: string | undefined) => value === 'contractor' ? c.contractor : value === 'client' ? c.client : value || '—'
  const workItems = rows.work.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  const incompleteWorkCount = workItems.filter(row => rowTotal(row, 'work') === null).length
  const messages = language === 'ua' ? { loading: 'Завантаження кошторису…', loadError: 'Не вдалося завантажити кошторис.', dirty: 'Є незбережені зміни.', saving: 'Збереження…', saved: 'Збережено.', error: 'Не вдалося зберегти. Спробуйте ще раз.', conflict: 'Кошторис змінено в іншій сесії. Ваші зміни залишилися тут.', save: 'ЗБЕРЕГТИ', retry: 'СПРОБУВАТИ ЩЕ РАЗ', reload: 'ЗАВАНТАЖИТИ ЗБЕРЕЖЕНЕ', confirm: 'Відкинути незбережені зміни та завантажити збережену версію?' } : { loading: 'Načítání rozpočtu…', loadError: 'Rozpočet se nepodařilo načíst.', dirty: 'Máte neuložené změny.', saving: 'Ukládání…', saved: 'Uloženo.', error: 'Uložení se nezdařilo. Zkuste to znovu.', conflict: 'Rozpočet byl změněn v jiné relaci. Vaše změny zůstaly zde.', save: 'ULOŽIT', retry: 'ZKUSIT ZNOVU', reload: 'NAČÍST ULOŽENÉ', confirm: 'Zahodit neuložené změny a načíst uloženou verzi?' }
  useEffect(() => {
    if (!onEstimateAnalysis || status === 'loading' || status === 'loadError') return
    const source = document.source
    const preview = source && typeof source === 'object' && 'preview' in source && source.preview && typeof source.preview === 'object' && 'rows' in source.preview && Array.isArray(source.preview.rows) ? source.preview.rows : []
    const flagged = rows.work.filter(row => row.source && preview.some((entry: unknown) => entry && typeof entry === 'object' && 'number' in entry && entry.number === row.source?.row && 'issues' in entry && Array.isArray(entry.issues) && entry.issues.length > 0))
    onEstimateAnalysis({ projectId, revision, dirty: status !== 'saved', financial: analysisFinancialSnapshot(document, customerBudget), rows: document.rows.work.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM')).map(row => ({ id: row.stableId ?? `legacy:work:${row.id}`, name: row.description })), reviewRows: flagged.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM')).map(row => ({ id: row.stableId ?? `legacy:work:${row.id}`, name: row.description })), origin: null, openNext: (target, rowId) => {
      setEstimateOpen(true); setSummaryOpen(true)
      if (target === 'contractPrice') { if (financialSettings.current) { financialSettings.current.open = true; requestAnimationFrame(() => financialSettings.current?.querySelector<HTMLInputElement>('input[inputmode=decimal]')?.focus()) }; return }
      if (target === 'row' && rowId) { const row = rows.work.find(item => (item.stableId ?? `legacy:work:${item.id}`) === rowId && (!item.kind || item.kind === 'item') && (!item.source || item.source.type === 'ITEM')); if (row) { setSelectedRowId(row.id); setModal({ rowId: row.id, kind: 'work' }); return } }
      if (target === 'materialsReview' && materialReviewButton.current) { materialReviewButton.current.focus(); return }
      if (target === 'materials') { const row = rows.work.find(item => (!item.kind || item.kind === 'item') && (!item.source || item.source.type === 'ITEM') && (!item.materialPayer || hundredths(item.costs?.materials ?? '') === null)); if (row) { setSelectedRowId(row.id); setModal({ rowId: row.id, kind: 'materials', focusMaterial: true }); return } }
      if (['transportReview', 'laborReview', 'otherReview'].includes(target)) { const section = target.replace('Review', '') as 'transport' | 'labor' | 'other'; const button = window.document.querySelector<HTMLButtonElement>(`[data-cost-review="${section}"]`); if (button) { button.focus(); return } setOpenCostSections([section]); requestAnimationFrame(() => { const editor = window.document.getElementById(`${costSectionsId}-${section}`); (editor?.querySelector<HTMLInputElement>('input') ?? editor?.querySelector<HTMLButtonElement>('button'))?.focus() }); return }
      if (['transport', 'labor', 'other'].includes(target)) { const key = target === 'transport' ? 'delivery' : target as 'labor' | 'other'; const row = workItems.find(item => hundredths(item.costs?.[key] ?? '') === null); if (row) { setSelectedRowId(row.id); setModal({ rowId: row.id, kind: key }); return } }
      if (['materials', 'materialsReview', 'transport', 'labor', 'other'].includes(target)) { const section = target === 'materialsReview' ? 'materials' : target as CostSection; setOpenCostSections([section]); requestAnimationFrame(() => { const editor = window.document.getElementById(`${costSectionsId}-${section}`); (editor?.querySelector<HTMLInputElement>('input') ?? editor?.querySelector<HTMLButtonElement>('button'))?.focus() }); return }
      if (['equipment', 'subcontracting', 'overhead', 'reserve'].includes(target)) { forecastFocus.current = target; openForecast(); return }
      requestAnimationFrame(() => documentElementScroll('.estimate-work-list'))
    } })
  }, [onEstimateAnalysis, projectId, revision, status, document, customerBudget, rows, forecastInputs, materialsReview, costReviews])
  if (status === 'loading' || status === 'loadError') return <section className="calculator" aria-label={c.title}><p role={status === 'loadError' ? 'alert' : 'status'}>{messages[status]}</p>{status === 'loadError' && <button type="button" className="details-button" onClick={() => { setStatus('loading'); setReload(value => value + 1) }}>{messages.retry}</button>}</section>
  const forecast = projectForecast(rows, forecastInputs, materialsReview, costReviews)
  const forecastProfit = expectedProfit(price, forecast)
  const target = hundredths(simulationTarget)
  const targetRemainder = target !== null && target < 10000n ? 10000n - target : null
  const maximumCosts = price !== null && targetRemainder !== null ? price * targetRemainder / 10000n : null
  const minimumPrice = forecast !== null && targetRemainder !== null ? (forecast * 10000n + targetRemainder - 1n) / targetRemainder : null
  const achieved = price !== null && price > 0n && forecast !== null && targetRemainder !== null ? forecast * 10000n <= price * targetRemainder : null

  const ua = language === 'ua'
  // Only persisted data can complete a preparation step. Review and contract
  // confirmation have no persisted evidence in the current data model.
  const persistedItems = document.rows.work.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  const savedForecast = document.costForecast && typeof document.costForecast === 'object' && !Array.isArray(document.costForecast) ? Object.fromEntries(Object.entries(document.costForecast).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {}
  const persistedForecast = projectForecast(document.rows, savedForecast, document.materialsReview, document.costReviews)
  const completed = [revision > 0 && persistedItems.length > 0, false, !!customerName?.trim(), revision > 0 && persistedForecast !== null, false, false, false]
  const currentStep = completed.findIndex(done => !done)
  const stepNames = ua ? ['Кошторис', 'Перевірка рядків', 'Клієнт', 'Прогноз витрат', 'Ціна договору', 'Дати та бригада', 'Надсилання замовнику'] : ['Rozpočet', 'Kontrola řádků', 'Klient', 'Prognóza nákladů', 'Smluvní cena', 'Termíny a tým', 'Odeslání zákazníkovi']
  const stepHelp = ua ? [
    'Кошторис містить роботи об’єкта. У списку нижче додайте або відредагуйте назву, кількість, одиницю та ціну роботи, потім натисніть «ЗБЕРЕГТИ». Збережений рядок зараховується для першого кроку.',
    'Перевірка допомагає переглянути позначені імпортом рядки. Коли є такий рядок, відкрийте його через помічника, відредагуйте дані й збережіть кошторис. Саме рішення перевірки поки не зберігається, тому крок не завершується.',
    'Клієнт пов’язує об’єкт із замовником. Ім’я клієнта можна вказати під час створення або імпорту об’єкта; редагування клієнта існуючого об’єкта тут недоступне. Наявне ім’я зараховується для цього кроку.',
    'Прогноз показує очікувані витрати. Натисніть «РЕДАГУВАТИ ВИТРАТИ», заповніть обладнання, субпідряд, накладні витрати та резерв; у «Мої витрати» додайте наявні витрати на працю, матеріали, доставку або інші витрати; потрібен хоча б один заповнений рядок. Натисніть «ЗБЕРЕГТИ» в кошторисі; повний збережений прогноз зараховується для кроку.',
    'Ціна договору потрібна для оцінки прибутку. У блоці «Договірна ціна та маржа» введіть договірну ціну та натисніть «ЗБЕРЕГТИ». Окреме підтвердження ціни й завершення цього кроку поки недоступні.',
    'Дати та бригада мають визначати план виконання. Введення цих даних і завершення цього кроку в підготовці об’єкта поки недоступні.',
    'Надсилання замовнику має передавати підготовлені дані. Надсилання та завершення цього кроку поки недоступні; автоматичне повідомлення не створюється.'
  ] : [
    'Rozpočet obsahuje práce na stavbě. V seznamu níže přidejte nebo upravte název, množství, jednotku a cenu práce a klikněte na „ULOŽIT“. Uložený řádek se započítá do prvního kroku.',
    'Kontrola slouží k prohlédnutí řádků označených při importu. Pokud takový řádek existuje, otevřete jej přes pomocníka, upravte údaje a uložte rozpočet. Samotné rozhodnutí o kontrole se zatím neukládá, proto krok nelze dokončit.',
    'Klient propojuje stavbu se zákazníkem. Jméno lze zadat při vytvoření nebo importu stavby; úprava klienta existující stavby zde není dostupná. Vyplněné jméno se započítá do tohoto kroku.',
    'Prognóza ukazuje očekávané náklady. Klikněte na „UPRAVIT NÁKLADY“, vyplňte vybavení, subdodávky, režii a rezervu; v „Moje náklady“ přidejte náklady na práci, materiál, dopravu nebo ostatní náklady; je nutný alespoň jeden vyplněný řádek. V rozpočtu klikněte na „ULOŽIT“; úplná uložená prognóza se započítá do kroku.',
    'Smluvní cena slouží k odhadu zisku. V části „Smluvní cena a marže“ zadejte smluvní cenu a klikněte na „ULOŽIT“. Samostatné potvrzení ceny a dokončení tohoto kroku zatím nejsou dostupné.',
    'Termíny a tým mají určovat plán provedení. Zadání těchto údajů a dokončení tohoto kroku v přípravě stavby zatím nejsou dostupné.',
    'Odeslání zákazníkovi má předat připravené údaje. Odeslání ani dokončení tohoto kroku zatím nejsou dostupné; automatická zpráva se nevytvoří.'
  ]
  const stepTips = ua ? ['Додайте та збережіть роботи.', 'Перевірте рядки кошторису.', 'Вкажіть замовника об’єкта.', 'Заповніть прогноз витрат.', 'Вкажіть ціну договору.', 'Визначте дати та бригаду.', 'Підготуйте надсилання замовнику.'] : ['Přidejte a uložte práce.', 'Zkontrolujte řádky rozpočtu.', 'Uveďte zákazníka stavby.', 'Vyplňte prognózu nákladů.', 'Uveďte smluvní cenu.', 'Určete termíny a tým.', 'Připravte odeslání zákazníkovi.']
  const canAct = currentStep === 0 || currentStep === 3
  function showEstimate() {
    if (workspaceView !== 'estimate') onWorkspaceView?.('estimate')
    setEstimateOpen(true)
    requestAnimationFrame(() => documentElementScroll('.estimate-work-list'))
  }
  function actOnStep() {
    if (currentStep === 0) showEstimate()
    else if (currentStep === 3) openForecast()
  }
  function documentElementScroll(selector: string) { window.document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const fields = ua ? { equipment: 'Обладнання, Kč', subcontracting: 'Субпідряд, Kč', overhead: 'Накладні витрати, Kč', reserve: 'Резерв ризику, Kč' } : { equipment: 'Vybavení, Kč', subcontracting: 'Subdodávky, Kč', overhead: 'Režie, Kč', reserve: 'Riziková rezerva, Kč' }
  const readinessCount = completed.filter(Boolean).length
  const unavailable = ua ? 'Підтвердженого збереженого процесу поки немає.' : 'Potvrzený ukládaný postup zatím není dostupný.'
  const stageLabels = ua ? ['Кошторис', 'Надіслати замовнику', 'Почати роботу', 'Фактури та оплати'] : ['Rozpočet', 'Odeslat zákazníkovi', 'Zahájit práci', 'Faktury a platby']
  const stageIcons = [
    { name: 'estimate', shape: <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" /> },
    { name: 'send', shape: <path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13" /> },
    { name: 'start', shape: <path d="M4 14v-2a8 8 0 0 1 16 0v2M2 14h20v3H2zM12 4v5M8 5v3m8-3v3" /> },
    { name: 'invoice', shape: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 15h2" /></> },
  ]
  const nextInfo = currentStep === 0 ? (ua ? 'Додайте та збережіть роботи у кошторисі.' : 'Přidejte a uložte práce do rozpočtu.') : currentStep === 1 ? (ua ? 'Рішення перевірки рядків поки не зберігається.' : 'Rozhodnutí o kontrole řádků se zatím neukládá.') : currentStep === 3 ? (ua ? 'Заповніть і збережіть прогноз витрат.' : 'Vyplňte a uložte prognózu nákladů.') : unavailable
  const stageRail = <nav aria-label={ua ? 'Етапи об’єкта' : 'Fáze stavby'}><ol className="object-stage-rail">{stageLabels.map((label, index) => <li key={label}><button type="button" disabled={index === 1 || index === 2 || (index === 3 && !onWorkspaceView)} title={index === 1 || index === 2 ? unavailable : undefined} aria-current={index === 0 && workspaceView === 'estimate' || index === 3 && workspaceView === 'invoice' ? 'page' : undefined} onClick={() => { if (index === 0) showEstimate(); else if (index === 3) onWorkspaceView?.('invoice') }}><span aria-hidden="true">{index + 1}</span><svg className="stage-icon" data-icon={stageIcons[index].name} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{stageIcons[index].shape}</svg><strong>{label}</strong>{(index === 1 || index === 2) && <small>{ua ? 'Недоступно' : 'Nedostupné'}</small>}</button></li>)}</ol>{onWorkspaceView && <div className="object-view-links"><button type="button" aria-current={workspaceView === 'overview' ? 'page' : undefined} onClick={() => onWorkspaceView('overview')}>{ua ? 'Зведення' : 'Přehled'}</button></div>}</nav>
  const nextAction = <section className="object-next-action" aria-label={ua ? 'Наступна дія' : 'Další krok'}><p>{nextInfo}</p>{canAct && <button type="button" className="details-button" onClick={actOnStep}>{currentStep === 0 ? (ua ? 'ДО КОШТОРИСУ' : 'K ROZPOČTU') : (ua ? 'ДО ПРОГНОЗУ' : 'K PROGNÓZE')}</button>}</section>
  const checks = <details className="estimate-legacy-details owner-preparation" open={checksOpen} onToggle={event => setChecksOpen(event.currentTarget.open)}><summary>{ua ? `Перевірки · ${readinessCount} із 7` : `Kontroly · ${readinessCount} ze 7`}</summary>
    {nextAction}
    <section className="fanda-wizard" aria-label={ua ? 'Підготовка об’єкта' : 'Příprava stavby'}><div className="fanda-wizard-heading"><h3>{ua ? 'Перевірки готовності' : 'Kontroly připravenosti'}</h3></div><progress value={completed.filter(Boolean).length} max={7} aria-label={ua ? 'Виконано кроків' : 'Dokončené kroky'} /><ol>{stepNames.map((name, index) => <li key={name} aria-current={index === currentStep ? 'step' : undefined} onClick={index === 0 ? () => documentElementScroll('.estimate-work-list') : undefined} style={index === 0 ? { cursor: 'pointer' } : undefined}>{index === 0 ? <button type="button" style={{ border: 0, padding: 0, background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>{index + 1}. {name}</button> : <span>{index + 1}. {name}</span>}{onStepHelp && <span className="wizard-help-wrap"><button type="button" className="wizard-help" aria-label={ua ? `Допомога: ${name}` : `Nápověda: ${name}`} aria-describedby={`wizard-help-tip-${index}`} aria-haspopup="dialog" onKeyDown={event => { if (event.key === 'Escape') setDismissedHelpTip(index) }} onBlur={() => setDismissedHelpTip(null)} onMouseLeave={() => setDismissedHelpTip(null)} onClick={event => { event.stopPropagation(); onStepHelp(name, stepHelp[index], event.currentTarget, { projectId, checkId: index + 1, status: completed[index] ? 'done' : index === currentStep ? 'current' : 'pending' }) }}><img src={contextualAssistantIcon} alt="" /></button><span className={`wizard-help-tooltip${dismissedHelpTip === index ? ' dismissed' : ''}`} role="tooltip" id={`wizard-help-tip-${index}`}>{stepTips[index]}</span></span>}<small>{completed[index] ? (ua ? 'Виконано' : 'Hotovo') : index === currentStep ? (ua ? 'Поточний' : 'Aktuální') : (ua ? 'Не завершено' : 'Nedokončeno')}</small></li>)}</ol></section>
    </details>
  const forecastSections: { key: CostSection; label: string }[] = [{ key: 'labor', label: c.labor }, { key: 'materials', label: ua ? 'Матеріали підрядника' : 'Materiál dodavatele' }, { key: 'transport', label: c.transport }, { key: 'other', label: c.other }]
  const materialStatus = materialCostStatus(rows, materialsReview)
  const missingForecast = [...forecastSections.filter(({ key }) => key === 'materials' ? materialStatus.total === null : workCostStatus(rows, key as 'transport' | 'labor' | 'other', costReviews[key]).total === null).map(({ label }) => label), ...Object.entries(fields).filter(([key]) => hundredths(forecastDraft[key] ?? '') === null).map(([, label]) => label.replace(', Kč', ''))]
  const stagedForecast = projectForecast(rows, forecastDraft, materialsReview, costReviews)
  const invalidForecast = Object.keys(fields).some(key => !!forecastDraft[key]?.trim() && hundredths(forecastDraft[key]) === null)
  const forecastChanged = Object.keys(fields).some(key => (forecastDraft[key] ?? '') !== (forecastInputs[key] ?? ''))
  function applyForecast() {
    if (invalidForecast) return
    if (forecastChanged) { setForecastInputs(forecastDraft); markDirty() }
    setForecastOpen(false)
  }
  return <>{leaveAction && createPortal(<dialog ref={leaveDialog} className="estimate-calc-dialog" aria-labelledby="estimate-leave-title" onCancel={event => { event.preventDefault(); setLeaveAction(null) }}>
    <h2 id="estimate-leave-title">{ua ? 'Є незбережені зміни' : 'Máte neuložené změny'}</h2>
    <p>{ua ? 'Зберегти зміни в кошторисі перед виходом?' : 'Uložit změny rozpočtu před odchodem?'}</p>
    {(status === 'error' || status === 'conflict') && <p role="alert">{messages[status]}</p>}
    <div className="estimate-dialog-actions"><button type="button" className="details-button" onClick={() => setLeaveAction(null)}>{ua ? 'Залишитися' : 'Zůstat'}</button><button type="button" className="details-button" disabled={status === 'saving'} onClick={discardAndLeave}>{ua ? 'Не зберігати' : 'Neukládat'}</button><button type="button" className="new-project-button" disabled={status === 'saving' || status === 'conflict'} onClick={() => void saveAndLeave()}>{ua ? 'Зберегти' : 'Uložit'}</button></div>
  </dialog>, window.document.body)}{saveToast && <div className="project-toast" role="status"><span aria-hidden="true">✓</span><span>{ua ? 'Зміни збережено' : 'Změny byly uloženy'}</span><button type="button" onClick={() => setSaveToast(false)} aria-label={ua ? 'Закрити повідомлення' : 'Zavřít oznámení'}>×</button></div>}{forecastOpen && <dialog {...forecastBackdrop} ref={forecastDialog} className="estimate-calc-dialog forecast-dialog" aria-labelledby="forecast-title" onCancel={event => { event.preventDefault(); setForecastOpen(false) }}>
    <div className="estimate-dialog-heading"><h2 id="forecast-title">{ua ? 'Прогноз витрат' : 'Prognóza nákladů'}</h2><button type="button" className="modal-close" onClick={() => setForecastOpen(false)} aria-label={ua ? 'Закрити' : 'Zavřít'}><span aria-hidden="true">×</span></button></div>
    <div className="forecast-breakdown">{forecastSections.map(({ key, label }) => { const value = key === 'materials' ? materialStatus.total : workCostStatus(rows, key as 'transport' | 'labor' | 'other', costReviews[key]).total; return <div key={key}><span>{label}</span>{value !== null && <strong>{money(value)}</strong>}</div> })}</div>
    <div className="forecast-category-controls"><label>{ua ? 'Категорія витрат' : 'Kategorie nákladů'}<select value={forecastSection} disabled={forecastChanged} onChange={event => setForecastSection(event.target.value as CostSection)}>{groups.map(section => <option key={section} value={section}>{c[section]}</option>)}</select></label><button type="button" className="details-button forecast-edit-categories" disabled={forecastChanged} title={forecastChanged ? (ua ? 'Спочатку застосуйте або скасуйте зміни' : 'Nejprve použijte nebo zrušte změny') : undefined} onClick={() => { setForecastOpen(false); setOpenCostSections([forecastSection]); requestAnimationFrame(() => documentElementScroll('.estimate-cost-inputs')) }}>{ua ? 'РЕДАГУВАТИ КАТЕГОРІЮ' : 'UPRAVIT KATEGORII'}</button></div>
    <div className="estimate-dialog-fields forecast-fields">{Object.entries(fields).map(([key, label]) => <label key={key}>{label}<input data-forecast-key={key} inputMode="decimal" value={forecastDraft[key] ?? ''} onChange={event => { const value = event.target.value; setForecastDraft(previous => ({ ...previous, [key]: value })) }} aria-invalid={!!forecastDraft[key]?.trim() && hundredths(forecastDraft[key]) === null} /></label>)}</div>
    <div className="estimate-dialog-result forecast-total"><span>{ua ? 'Прогноз витрат підрядника' : 'Prognóza nákladů dodavatele'}</span>{stagedForecast !== null && <strong>{money(stagedForecast)}</strong>}</div>
    {stagedForecast === null && <p className="forecast-missing">{ua ? 'Заповніть або виправте:' : 'Vyplňte nebo opravte:'} {missingForecast.join(', ')}.</p>}
    <details className="forecast-info"><summary>{ua ? 'Інформація про розрахунок' : 'Informace o výpočtu'}</summary><p>{ua ? 'Сума робіт не є витратами. Матеріали клієнта не входять до витрат підрядника. Усі поля мають бути заповнені; для відсутніх витрат введіть 0. ПДВ не розраховується; перевірте єдину базу ПДВ.' : 'Cena prací není nákladem. Materiál zákazníka není nákladem dodavatele. Vyplňte všechna pole; pokud náklad neexistuje, zadejte 0. DPH se nepočítá; ověřte stejný základ DPH.'}</p></details>
    <div className="estimate-dialog-actions"><button type="button" className="details-button" onClick={() => setForecastOpen(false)}>{ua ? 'СКАСУВАТИ' : 'ZRUŠIT'}</button><button type="button" className="new-project-button" disabled={invalidForecast} onClick={applyForecast}>{ua ? 'ЗАСТОСУВАТИ' : 'POUŽÍT'}</button></div>
  </dialog>}<div hidden={workspaceView !== 'estimate'}><section className="calculator" aria-label={c.title}>
    {preparationTarget ? createPortal(stageRail, preparationTarget) : workspaceView === 'estimate' && stageRail}
    {checksTarget ? createPortal(checks, checksTarget) : !preparationTarget && workspaceView === 'estimate' && checks}
    <header className="brief-header estimate-disclosure-header"><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><h2>{language === 'ua' ? 'Кошторис' : 'Rozpočet'}</h2><details className="financial-hint"><summary aria-label={ua ? 'Про введення чисел' : 'O zadávání čísel'}>ⓘ</summary><p>{c.precision}</p></details></div><div className="brief-header-actions">{status === 'dirty' && <span role="status" style={{ fontSize: 12 }}>{ua ? 'Є незбережені зміни' : 'Máte neuložené změny'}</span>}{stickySaveTarget ? createPortal(<SaveButton type="button" language={language} state={status === 'conflict' ? 'error' : status} disabled={status === 'conflict'} onClick={() => void save()} />, stickySaveTarget) : <SaveButton type="button" language={language} state={status === 'conflict' ? 'error' : status} disabled={status === 'conflict'} onClick={() => void save()} />}<button type="button" className="brief-toggle" aria-expanded={estimateOpen} aria-controls={estimateBodyId} aria-label={estimateOpen ? (ua ? 'Згорнути кошторис' : 'Sbalit rozpočet') : (ua ? 'Розгорнути кошторис' : 'Rozbalit rozpočet')} title={estimateOpen ? (ua ? 'Згорнути кошторис' : 'Sbalit rozpočet') : (ua ? 'Розгорнути кошторис' : 'Rozbalit rozpočet')} onClick={() => setEstimateOpen(open => !open)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button></div></header>{(status === 'error' || status === 'conflict') && <p role="alert">{messages[status]}</p>}{status === 'conflict' && <button type="button" className="details-button" onClick={() => { if (window.confirm(messages.confirm)) { setStatus('loading'); setReload(value => value + 1) } }}>{messages.reload}</button>}<div id={estimateBodyId} hidden={!estimateOpen}><div className="calculator-heading">{status === 'saving' && <p role="status">{messages[status]}</p>}{incompleteWorkCount > 0 && <p role="status">{ua ? `Рядків потребують заповнення: ${incompleteWorkCount}` : `Řádky vyžadující doplnění: ${incompleteWorkCount}`}</p>}</div>
    {projectId === testProjectId && <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><button type="button" className="details-button" onClick={populateTestEstimate}>{ua ? 'ЗАПОВНИТИ ПРИКЛАД' : 'VYPLNIT VZOR'}</button><details className="financial-hint"><summary aria-label={ua ? 'Про приклад кошторису' : 'O vzoru rozpočtu'}>ⓘ</summary><p>{ua ? 'Орієнтовні обсяги та ціни. Перевірте і змініть їх перед використанням.' : 'Orientační množství a ceny. Před použitím je zkontrolujte a upravte.'}</p></details></div>}
    <div className="estimate-sheet-layout"><div className="estimate-sheet-main"><EstimateSheet rows={exampleSheetRows(rows.work)} selectedId={selectedRowId} language={language} client={client} tenantId={tenantId}
      onChange={(id, field, value) => update('work', id, field, value)}
      renderWork={(row, index) => <WorkName items={catalogItems} catalogStatus={catalogStatus} retryCatalog={retryCatalog} createItem={createItem} floating row={{ ...row, description: exampleWorkName(row, language) }} index={index} c={c} label={`${ua ? 'Вид роботи' : 'Druh práce'} ${row.source?.row ?? index + 1}`} update={value => update('work', row.id, 'description', value)} select={item => { setRows(previous => ({ ...previous, work: selectWorkItem(previous.work, row.id, item) })); markDirty() }} />}
      onSelect={setSelectedRowId}
      onEdit={id => setModal({ rowId: id, kind: 'work' })}
      onCalculator={(id, kind) => setModal({ rowId: id, kind })}
      onAdd={(afterId, category) => { const id = nextId.current++; newWorkIds.current.add(id); setRows(previous => ({ ...previous, work: insertWorkAfter(previous.work, { ...newWorkRow(id), category }, afterId) })); setSelectedRowId(id); markDirty() }}
      onRemove={row => {
        const empty = newWorkIds.current.has(row.id) && ![row.description, row.quantity, row.unit, row.rate, row.purchaser, ...Object.values(row.costs ?? {}), ...Object.values(row.customValues ?? {}), row.materialDetail?.waste ?? '', row.materialDetail?.manual ?? '', ...(row.materialDetail?.items.flatMap(item => Object.values(item)) ?? [])].some(value => value.trim())
        if (!empty && !window.confirm(ua ? 'Видалити цей рядок роботи?' : 'Odstranit tento řádek práce?')) return
        newWorkIds.current.delete(row.id)
        setRows(previous => ({ ...previous, work: previous.work.filter(item => item.id !== row.id) }))
        markDirty()
      }}
      onSection={() => setSectionEditor({ id: null, name: '' })}
      onRename={row => setSectionEditor({ id: row.id, name: row.description })} /></div></div>
    <section className="estimate-owner-summary"><header className="brief-header estimate-disclosure-header"><div className="estimate-summary-heading"><h3>{ua ? 'Фінансовий підсумок' : 'Finanční souhrn'}</h3><details className="financial-hint"><summary aria-label={ua ? 'Про розрахунок витрат і прибутку' : 'O výpočtu nákladů a zisku'}>ⓘ</summary><p>{ua ? 'Витрати підрядника враховують внесені категорії та прогноз. Матеріали під роботами враховуються за вказаним платником; додаткові матеріали перевіряються на дублювання. Прибуток розраховується від ціни договору, а не від бюджету клієнта. Сума кошторису не є підтвердженим доходом чи оплатою.' : 'Náklady dodavatele vycházejí ze zadaných kategorií a prognózy. Materiál u prací se započítá podle plátce; další materiál se kontroluje na duplicity. Zisk se počítá ze smluvní ceny, nikoli z rozpočtu zákazníka. Cena rozpočtu není potvrzeným příjmem ani platbou.'}</p></details></div><button type="button" className="brief-toggle" aria-expanded={summaryOpen} aria-controls={summaryBodyId} aria-label={summaryOpen ? (ua ? 'Згорнути фінансовий підсумок' : 'Sbalit finanční souhrn') : (ua ? 'Розгорнути фінансовий підсумок' : 'Rozbalit finanční souhrn')} title={summaryOpen ? (ua ? 'Згорнути фінансовий підсумок' : 'Sbalit finanční souhrn') : (ua ? 'Розгорнути фінансовий підсумок' : 'Rozbalit finanční souhrn')} onClick={() => setSummaryOpen(open => !open)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button></header><div id={summaryBodyId} hidden={!summaryOpen}><dl className="estimate-financial-metrics"><div><dt>{ua ? 'Вартість кошторису без ПДВ' : 'Cena rozpočtu bez DPH'}</dt><dd><output aria-live="polite">{summaryDisplay(workTotal)}</output></dd></div>{[[ua ? 'Витрати підрядника' : 'Náklady dodavatele', summaryDisplay(forecast)], [ua ? 'Прогноз прибутку' : 'Odhadovaný zisk', summaryDisplay(forecastProfit)], [ua ? 'Маржа' : 'Marže', forecastProfit !== null && price !== null && price > 0n ? margin(forecastProfit, price) ?? '—' : '—']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><div className="estimate-tax-summary" style={{ display: 'grid', gap: 8, margin: '8px 0' }}>
      {!taxSelectorOpen ? <button type="button" className="details-button" style={{ justifySelf: 'start' }} onClick={() => setTaxSelectorOpen(true)}>{ua ? '+ Додати ПДВ' : '+ Přidat DPH'}</button> : <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}><label>{ua ? 'Податковий режим' : 'Daňový režim'}<select value={taxMode ?? ''} onChange={event => { const next = event.target.value as EstimateTaxMode; if (next !== taxMode) { setTaxMode(next); markDirty() } }}><option value="" disabled>{ua ? 'Оберіть режим' : 'Vyberte režim'}</option><option value="STANDARD_12">DPH 12 %</option><option value="STANDARD_21">DPH 21 %</option><option value="NON_PAYER">{ua ? 'Не платник ПДВ' : 'Neplátce DPH'}</option><option value="REVERSE_CHARGE">{ua ? 'PDP / податок сплачує замовник' : 'PDP / daň odvede zákazník'}</option></select></label>{taxMode && <button type="button" className="details-button" onClick={() => { setTaxMode(null); setTaxSelectorOpen(false); markDirty() }}>{ua ? 'Прибрати ПДВ' : 'Odebrat DPH'}</button>}</div>}
      {taxMode && workTotal !== null && <><div>{taxAmount !== null ? <span>DPH: {money(taxAmount)}</span> : <span>{taxMode === 'NON_PAYER' ? (ua ? 'Не платник ПДВ' : 'Neplátce DPH') : (ua ? 'PDP / податок сплачує замовник' : 'PDP / daň odvede zákazník')}</span>}</div><div><strong>{ua ? 'Загальна вартість' : 'Cena celkem'}: {money(workTotal + (taxAmount ?? 0n))}</strong></div></>}
    </div>
    {(price === null || price === 0n || forecast === null) && <div className="estimate-summary-missing"><details className="financial-hint estimate-summary-info"><summary aria-label={ua ? 'Про прогноз витрат' : 'O prognóze nákladů'}>ⓘ</summary><p>{forecast === null ? (ua ? 'Для прогнозу прибутку потрібен заповнений прогноз витрат підрядника.' : 'Pro odhad zisku je třeba vyplnit prognózu nákladů dodavatele.') : (ua ? 'Для прогнозу прибутку вкажіть договірну ціну.' : 'Pro odhad zisku zadejte smluvní cenu.')}</p></details><p>{forecast === null ? (ua ? 'Для прогнозу уточніть витрати.' : 'Pro prognózu doplňte náklady.') : (ua ? 'Для прибутку вкажіть договірну ціну.' : 'Pro výpočet zisku zadejte smluvní cenu.')} {forecast !== null && <button type="button" className="details-button" onClick={() => { if (financialSettings.current) { financialSettings.current.open = true; financialSettings.current.scrollIntoView({ behavior: 'smooth', block: 'center' }) } }}>{ua ? 'Ціна договору' : 'Smluvní cena'}</button>}</p></div>}

    <section className="estimate-cost-inputs"><h3>{ua ? 'Мої витрати' : 'Moje náklady'}</h3>
    <table className="estimate-cost-categories"><tbody>{groups.map(section => <tr key={section}><th scope="row"><span className="estimate-cost-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{section === 'materials' ? <><path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5" /></> : section === 'transport' ? <><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></> : section === 'labor' ? <><path d="M4 15v-2a8 8 0 0 1 16 0v2M2 15h20v3H2zM12 5v5M8 6v3m8-3v3"/></> : <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>}</svg></span><span>{c[section]}</span></th><td>{section === 'materials' && materialStatus.total === null && materialStatus.entered !== null ? <><strong>{money(materialStatus.entered)}</strong><small>{ua ? ' · часткова сума під роботами, неповні дані' : ' · částečná částka u prací, neúplné údaje'}</small></> : <>{summaryDisplay(section === 'materials' ? materialStatus.total : workCostStatus(rows, section as 'transport' | 'labor' | 'other', costReviews[section]).total)}{section === 'materials' && materialStatus.entered !== null && <small>{ua ? 'Введено під роботами' : 'Zadáno u prací'}: {money(materialStatus.entered)}</small>}</>}</td></tr>)}</tbody></table>
    <button type="button" className="details-button estimate-edit-costs" onClick={openForecast}>{ua ? 'Редагувати витрати' : 'Upravit náklady'}</button>
    {materialStatus.reviewNeeded && <p role="alert">{ua ? 'Перевірте, чи додаткові матеріали не повторюють витрати під роботами.' : 'Ověřte, zda další materiál neopakuje náklady u prací.'} <button type="button" className="details-button" ref={materialReviewButton} onClick={() => { setMaterialsReview(materialReviewKey(rows)); markDirty() }}>{ua ? 'Підтверджую: дублювання немає' : 'Potvrzuji: bez duplicit'}</button></p>}
    {(['transport', 'labor', 'other'] as const).map(section => {
      const status = workCostStatus(rows, section, costReviews[section]); const key = section === 'transport' ? 'delivery' : section; const nextWork = workItems.find(row => hundredths(row.costs?.[key] ?? '') === null)
      return <div key={section} className="work-cost-review">
        {(status.unknown || status.reviewNeeded) && <p>{c[section]}: {status.unknown ? (ua ? 'заповніть витрати під кожною роботою (введіть 0, якщо витрат немає).' : 'doplňte náklady u každé práce (pokud náklad není, zadejte 0).') : (ua ? 'перевірте можливе дублювання загальної категорії та робіт.' : 'ověřte možné duplicity kategorie a prací.')}</p>}
        {status.unknown && nextWork && <button type="button" className="details-button" onClick={() => { setSelectedRowId(nextWork.id); setModal({ rowId: nextWork.id, kind: key }) }}>{ua ? 'Вказати' : 'Doplnit'} {c[section]}: {exampleWorkName(nextWork, language)}</button>}
        {status.reviewNeeded && !status.unknown && status.additional !== null && <><p>{ua ? 'Під роботами' : 'U prací'}: {money(status.entered!)} · {ua ? 'Загальна категорія' : 'Obecná kategorie'}: {money(status.additional)}</p><button type="button" data-cost-review={section} className="details-button" onClick={() => { setCostReviews(previous => ({ ...previous, [section]: workCostReviewKey(rows, section) })); markDirty() }}>{ua ? `Підтверджую: ${c[section]} не дублюються` : `Potvrzuji: ${c[section]} nejsou duplicitní`}</button></>}
      </div>
    })}
    {openCostSections.length > 0 && <button type="button" className="details-button estimate-close-cost-editor" onClick={() => setOpenCostSections([])}>{ua ? 'Закрити' : 'Zavřít'}</button>}
    {groups.map(section => <section className="calculator-section" key={section}>
      <div id={`${costSectionsId}-${section}`} hidden={!openCostSections.includes(section)}>{section === 'materials' && <p>{ua ? 'Лише додаткові матеріали, не внесені під роботами.' : 'Pouze další materiál nezadaný u prací.'}</p>}<button type="button" className="details-button" onClick={() => add(section)}>+ {c.add}</button>{rows[section].length === 0 && <p className="calculator-empty">{c.noRows}</p>}
      {section !== 'work' && rows[section].map((row, index) => <div className="calculator-row" key={row.id} data-sample-cost={row.stableId?.startsWith(`example-cost:${projectId}:`) ? "" : undefined}>
        <div className="calculator-row-top"><div><strong>{String(index + 1).padStart(2, '0')}</strong>{row.stableId?.startsWith(`example-cost:${projectId}:`) && <details className="financial-hint" style={{ display: 'inline-block', margin: '0 0 0 6px' }}><summary aria-label={ua ? 'Про приклад витрат' : 'O příkladu nákladů'}>ⓘ</summary><p>{ua ? 'Приклад витрат. Перевірте суму перед використанням.' : 'Příklad nákladů. Před použitím částku ověřte.'}</p></details>}</div><button type="button" className="calculator-remove" onClick={() => { markDirty(); setRows(previous => ({ ...previous, [section]: previous[section].filter(item => item.id !== row.id) })) }}>{c.remove}</button></div>
        <div className="calculator-fields">
          <label>{section === 'labor' ? c.worker : c.description}<input value={exampleCostName(row, language)} onChange={event => update(section, row.id, 'description', event.target.value)} /></label>
          {section !== 'transport' && section !== 'other' && <label>{section === 'labor' ? c.hours : c.quantity}<input inputMode="decimal" value={row.quantity} onChange={event => update(section, row.id, 'quantity', event.target.value)} aria-invalid={row.quantity !== '' && hundredths(row.quantity) === null} /></label>}
          <label>{section === 'labor' ? c.hourly : section === 'materials' ? c.unitCost : c.amount}<input inputMode="decimal" value={row.rate} onChange={event => update(section, row.id, 'rate', event.target.value)} aria-invalid={row.rate !== '' && hundredths(row.rate) === null} /></label>
          {section === 'materials' && <label>{c.purchaser}<select value={row.purchaser} onChange={event => update(section, row.id, 'purchaser', event.target.value)}><option value="">{c.select}</option><option value="contractor">{c.contractor}</option><option value="client">{c.client}</option></select></label>}
        </div><p className="calculator-line-total">{c.lineTotal}: <strong>{rowTotal(row, section) === null ? '—' : display(rowTotal(row, section))}</strong></p>
      </div>)}</div>
    </section>)}
    </section><details ref={financialSettings} className="estimate-financial-settings"><summary id="estimate-price-title">{ua ? 'Ціна договору та маржа' : 'Smluvní cena a marže'} <details className="financial-hint margin-hint" onClick={event => event.stopPropagation()}><summary className="margin-help" aria-label={ua ? 'Що таке маржа?' : 'Co je marže?'}>ⓘ</summary><p>{ua ? 'Маржа — частка ціни, що залишається після витрат.' : 'Marže je část ceny, která zůstane po odečtení nákladů.'}</p></details></summary>    <section className="estimate-price-margin" aria-labelledby="estimate-price-title">
      <div className="estimate-price-controls">
        <label>{c.contractPrice}, Kč<input inputMode="decimal" value={contractPrice} onChange={event => { setPriceUndo(null); setContractPrice(event.target.value); markDirty() }} aria-invalid={contractPrice !== '' && price === null} /></label><button type="button" className="details-button" disabled={workTotal === null} onClick={() => { if (workTotal === null) return; setPriceUndo(contractPrice); setContractPrice(`${workTotal / 100n}.${(workTotal % 100n).toString().padStart(2, '0')}`); markDirty() }}>{ua ? 'ВЗЯТИ З КОШТОРИСУ' : 'PŘEVZÍT Z ROZPOČTU'}</button>{priceUndo !== null && <button type="button" className="details-button" onClick={() => { setContractPrice(priceUndo); setPriceUndo(null); markDirty() }}>{ua ? 'СКАСУВАТИ ЗМІНУ ЦІНИ' : 'VRÁTIT ZMĚNU CENY'}</button>}
        <div className="estimate-price-forecast"><span>{ua ? 'Прогноз витрат підрядника' : 'Prognóza nákladů dodavatele'}</span><strong>{summaryDisplay(forecast)}</strong></div>
        <fieldset className="margin-options"><legend>{ua ? 'Цільова маржа' : 'Cílová marže'}</legend>{['15', '20', '25', '30'].map(value => <label key={value}><input type="radio" name="simulation-margin" value={value} checked={simulationTarget === value} onChange={() => setSimulationTarget(value)} /> {value} %</label>)}</fieldset>
      </div>
      <div className="estimate-price-results" aria-live="polite">
        {forecastProfit !== null && <p>{c.expectedProfit}: <strong>{money(forecastProfit)}</strong></p>}
        {forecastProfit !== null && price !== null && price > 0n && <p>{ua ? 'Прогнозна маржа' : 'Prognózovaná marže'}: <strong>{margin(forecastProfit, price)}</strong></p>}
        {maximumCosts !== null && <p>{ua ? 'Межа витрат для цілі маржі (не прогноз)' : 'Limit nákladů pro cílovou marži (nejde o prognózu)'}: <strong>{money(maximumCosts)}</strong></p>}
        {minimumPrice !== null && <p>{ua ? 'Мінімальна ціна договору' : 'Minimální smluvní cena'}: <strong>{money(minimumPrice)}</strong></p>}
        {achieved !== null && <p>{ua ? 'Цільова маржа' : 'Cílová marže'}: <strong>{achieved ? (ua ? 'Досягнуто' : 'Splněno') : (ua ? 'Не досягнуто' : 'Nesplněno')}</strong></p>}

      </div>
      {(price === null || forecast === null || price === 0n) && <p>{price === 0n ? (ua ? 'Для розрахунку маржі ціна має бути більше нуля.' : 'Pro výpočet marže musí být cena větší než nula.') : price === null && forecast === null ? (ua ? 'Вкажіть договірну ціну та заповніть прогноз витрат.' : 'Zadejte smluvní cenu a vyplňte prognózu nákladů.') : price === null ? (ua ? 'Вкажіть договірну ціну.' : 'Zadejte smluvní cenu.') : (ua ? 'Заповніть прогноз витрат.' : 'Vyplňte prognózu nákladů.')}</p>}

    </section>
</details></div></section>{[customerBudget?.area, customerBudget?.rooms, customerBudget?.purchaser, customerBudget?.delivery, customerBudget?.start, customerBudget?.end].some(value => value?.trim()) && <details className="estimate-project-info"><summary>{ua ? 'Параметри об’єкта' : 'Přehled stavby'}</summary><dl>{[[ua ? 'Площа, м²' : 'Plocha, m²', customerBudget?.area], [ua ? 'Кімнати / зони' : 'Místnosti / zóny', customerBudget?.rooms], [ua ? 'Закупівля матеріалів' : 'Nákup materiálu', responsible(customerBudget?.purchaser)], [ua ? 'Доставка' : 'Doprava', responsible(customerBudget?.delivery)], [ua ? 'Початок' : 'Zahájení', customerBudget?.start], [ua ? 'Завершення' : 'Dokončení', customerBudget?.end]].filter(([, value]) => value && value !== '—').map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details>}
    {sectionEditor && <SectionDialog key={sectionEditor.id ?? 'new'} name={sectionEditor.name} language={language} onCancel={() => setSectionEditor(null)} onApply={name => { if (!name.trim()) return; const create = sectionEditor.id === null; const id = create ? nextId.current++ : sectionEditor.id!; setRows(previous => ({ ...previous, work: applySection(previous.work, id, name, create) })); markDirty(); setSectionEditor(null) }} />}
    {modal?.kind === 'work' && (modal.newRow || rows.work.find(row => row.id === modal.rowId)) && <WorkDialog items={catalogItems} catalogStatus={catalogStatus} retryCatalog={retryCatalog} createItem={createItem} key={modal.rowId} row={modal.newRow ?? rows.work.find(row => row.id === modal.rowId)!} language={language} onCancel={() => setModal(null)} onApply={values => { const { category, ...fields } = values; if (modal.newRow) { const row = { ...modal.newRow, ...fields, ...(category ? { category } : {}) }; setRows(previous => ({ ...previous, work: insertWorkAfter(previous.work, row, modal.afterId ?? null) })); setSelectedRowId(row.id) } else setRows(previous => ({ ...previous, work: previous.work.map(row => row.id === modal.rowId ? { ...row, ...fields, ...(row.category !== undefined || category !== (row.source?.category ?? '') ? { category } : {}) } : row) })); markDirty(); setModal(null) }} />}
    {modal && modal.kind !== 'work' && rows.work.find(row => row.id === modal.rowId) && <CalculatorDialog focusMaterial={modal.focusMaterial} key={`${modal.rowId}:${modal.kind}`} row={rows.work.find(row => row.id === modal.rowId)!} kind={modal.kind} language={language} onCancel={() => setModal(null)} onApply={values => { if (modal.kind === 'price') setRows(previous => ({ ...previous, work: previous.work.map(row => row.id === modal.rowId ? { ...row, rate: values.rate, quantity: values.quantity } : row) })); else if (modal.kind === 'materials') setRows(previous => ({ ...previous, work: applyMaterials(previous.work, modal.rowId, values.materialDetail, values.cost).map(row => { if (row.id !== modal.rowId) return row; const updated = { ...row }; if (values.materialPayer) updated.materialPayer = values.materialPayer; else delete updated.materialPayer; return updated }) })); else if (modal.kind !== 'work') updateCost(modal.rowId, modal.kind, values.cost); markDirty(); setModal(null) }} />}

  </div></section></div>{workspaceView === 'overview' && (() => {
    const snapshot = analysisFinancialSnapshot(document, customerBudget)
    const price = hundredths(document.contractPrice)
    const profit = expectedProfit(price, persistedForecast)
    const metrics: [string, string][] = []
    if (snapshot.work !== null) metrics.push([ua ? 'Вартість кошторису без ПДВ' : 'Cena rozpočtu bez DPH', money(snapshot.work)])
    if (snapshot.budget !== null) metrics.push([ua ? 'Бюджет клієнта' : 'Rozpočet zákazníka', money(snapshot.budget).replace(/ Kč$/, snapshot.currency ? ` ${snapshot.currency}` : '')])
    if (price !== null) metrics.push([ua ? 'Договірна ціна' : 'Smluvní cena', money(price)])
    if (persistedForecast !== null) metrics.push([ua ? 'Прогноз витрат' : 'Prognóza nákladů', money(persistedForecast)])
    if (profit !== null) metrics.push([ua ? 'Прогноз прибутку' : 'Odhad zisku', money(profit)])
    if (profit !== null && price !== null && price > 0n) metrics.push([ua ? 'Маржа' : 'Marže', margin(profit, price)!])
    return <section className="portfolio-overview" aria-label={ua ? 'Зведення об’єкта' : 'Přehled stavby'}><h2>{ua ? 'Зведення' : 'Přehled'}</h2><p>{ua ? 'Збережені дані. Витрати та прибуток — прогноз.' : 'Uložené údaje. Náklady a zisk jsou prognózou.'}</p>{metrics.length > 0 ? <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd style={{ margin: '4px 0', fontWeight: 700 }}>{value}</dd></div>)}</dl> : <p>{ua ? 'Збережених фінансових даних ще немає.' : 'Uložené finanční údaje zatím nejsou k dispozici.'}</p>}<button type="button" className="details-button" onClick={showEstimate}>{ua ? 'Відкрити кошторис' : 'Otevřít rozpočet'}</button></section>
  })()}{workspaceView === 'invoice' && <InvoicePreview taxMode={taxMode} language={language} projectName={projectName} customerName={customerName} companyName={companyName} rows={rows.work} />}</>
}
