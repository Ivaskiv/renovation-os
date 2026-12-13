import type { ProjectBriefSummary } from '../estimates/types'
import { SaveButton } from '../../shared/ui/SaveButton'
import { useBackdropDismiss } from '../../shared/ui/useBackdropDismiss'
import { projectColorMap } from '../crew/calendar'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import readXlsxFile from 'read-excel-file/universal'
import type { Sheet } from 'read-excel-file/universal'
import { previewSheet } from '../../xlsxPreview'
import type { ImportPreview } from '../../xlsxPreview'
import { Calculator, CalculatorDialogActions, calculatorCopy, expectedProfit, hundredths, linkedCostKeys, money, readWorkingEstimate } from '../estimates'
import type { EstimateAnalysisRequest, EstimateLeaveGuard, Language, RowCosts, WorkingEstimate, WorkspaceView } from '../estimates'
import type { NavigationState } from '../../app/navigation'
import { verifiedUserId } from '../auth/verifiedUserId'
import { ObjectScreen } from '../objectScreen/ObjectScreen'
import type { BriefValues } from '../../domain/objectScreenAdapter'

const importCopy = {
  ua: { importAction: 'ІМПОРТУВАТИ STAVBU', importUnavailable: 'Файл можна переглянути. Створення об’єктів із файлу поки недоступне.', importSelect: 'Оберіть файл та аркуш, щоб перевірити дані.', importFix: 'Перед майбутнім імпортом виправте дані у файлі та перевірте позначені рядки:', importRows: 'Рядків для перевірки', sourceSheet: 'Аркуш джерела', candidates: 'Можливі роботи', reviewCount: 'Рядків на перевірку', readiness: 'Стан імпорту', needsReview: 'Потребує перевірки', previewOnly: 'Готово до перегляду', workItems: 'МОЖЛИВІ РОБОТИ', reviewTitle: 'ПОТРЕБУЄ ПЕРЕВІРКИ', otherRows: 'Інші рядки джерела', sourceValues: 'ЗНАЧЕННЯ З ДЖЕРЕЛА', noWork: 'Робіт не знайдено.', noReview: 'Рядків для перевірки немає.', sourceOnly: 'Суми наведено з джерела; підсумкові рядки не додаються до позицій.', title: 'Перегляд імпорту XLSX', intro: 'Перевірте аркуш і підтвердьте створення об’єкта.', file: 'Оберіть файл XLSX', sheet: 'Оберіть аркуш', choose: 'Оберіть аркуш для перегляду', error: 'Не вдалося відкрити XLSX. Перевірте файл і спробуйте ще раз (максимум 10 МБ).', project: 'Назва проєкту / аркуша', estimate: 'Кошторис із джерела', customer: 'Клієнт', contract: 'Договірна ціна з файлу', missing: 'Немає даних', row: 'Рядок Excel', type: 'Тип', description: 'Опис', quantity: 'Кількість', unit: 'Одиниця', price: 'Ціна за одиницю', total: 'Сума з файлу', payer: 'Платник матеріалу', additional: 'Додаткова робота', review: 'Зауваження', none: 'Немає рядків для перегляду.', disclaimer: 'Значення з формул можуть бути застарілими або відсутніми. Перевірте оригінал; кошторис не є доходом чи оплатою. Рядки підсумків не додаються до позицій.', unsupported: 'Цей аркуш не схожий на кошторис: потрібні колонки «Druh práce», «Cena za jednotku», «Mn.», «Jednotky», «Cena». Оберіть аркуш кошторису.', notEstimateMark: ' — не кошторис', duplicateMetadata: 'Повторний ключ метаданих.', missingProject: 'Не вказано назву проєкту.', missingCustomer: 'Не вказано клієнта.', currency: 'Вкажіть валюту CZK.', invalidMetadata: 'Некоректна сума в метаданих.', noItems: 'Немає позицій ITEM.', invalidType: 'Невідомий тип рядка.', invalidKind: 'Вкажіть WORK або MATERIAL.', missingDescription: 'Відсутній опис.', missingValues: 'Перевірте кількість, одиницю та ціну.', invalidPayer: 'Перевірте платника матеріалу.', additionalIssue: 'Вкажіть YES або NO для додаткової роботи.', invalidTotal: 'Некоректна сума.', mismatch: 'Сума не відповідає кількості та ціні.', ambiguousSubtotal: 'Не вказано групу підсумку.', legacy: 'Історичний формат: класифікація та відсутні дані потребують перевірки.', cached: 'Збережене значення може бути застарілим.', reviewType: 'Тип рядка потребує перевірки.', materialUnknown: 'Значення mat потребує перевірки; платника не визначено.' },
  cz: { importAction: 'IMPORTOVAT STAVBU', importUnavailable: 'Soubor si můžete prohlédnout. Vytváření staveb ze souboru zatím není dostupné.', importSelect: 'Pro kontrolu údajů vyberte soubor a list.', importFix: 'Před budoucím importem opravte údaje v souboru a zkontrolujte označené řádky:', importRows: 'Řádků ke kontrole', sourceSheet: 'Zdrojový list', candidates: 'Možné práce', reviewCount: 'Řádky ke kontrole', readiness: 'Stav importu', needsReview: 'Vyžaduje kontrolu', previewOnly: 'Připraveno k náhledu', workItems: 'MOŽNÉ PRÁCE', reviewTitle: 'VYŽADUJE KONTROLU', otherRows: 'Ostatní zdrojové řádky', sourceValues: 'ZDROJOVÉ HODNOTY', noWork: 'Žádné práce nebyly nalezeny.', noReview: 'Žádné řádky ke kontrole.', sourceOnly: 'Částky jsou ze zdroje; souhrnné řádky se k položkám nepřičítají.', title: 'Náhled importu XLSX', intro: 'Zkontrolujte list a potvrďte vytvoření stavby.', file: 'Vyberte soubor XLSX', sheet: 'Vyberte list', choose: 'Vyberte list pro náhled', error: 'Soubor XLSX nelze otevřít. Zkontrolujte soubor a zkuste to znovu (maximálně 10 MB).', project: 'Název projektu / listu', estimate: 'Rozpočet ze zdroje', customer: 'Klient', contract: 'Smluvní cena ze souboru', missing: 'Bez údajů', row: 'Řádek Excelu', type: 'Typ', description: 'Popis', quantity: 'Množství', unit: 'Jednotka', price: 'Cena za jednotku', total: 'Částka ze souboru', payer: 'Plátce materiálu', additional: 'Vícepráce', review: 'Upozornění', none: 'Žádné řádky k náhledu.', disclaimer: 'Hodnoty vzorců mohou být zastaralé nebo chybět. Ověřte originál; rozpočet není výnos ani platba. Souhrnné řádky se nepřičítají k položkám.', unsupported: 'Tento list nevypadá jako rozpočet: potřebné sloupce „Druh práce“, „Cena za jednotku“, „Mn.“, „Jednotky“, „Cena“. Vyberte list rozpočtu.', notEstimateMark: ' — není rozpočet', duplicateMetadata: 'Duplicitní klíč metadat.', missingProject: 'Chybí název projektu.', missingCustomer: 'Chybí klient.', currency: 'Zadejte měnu CZK.', invalidMetadata: 'Neplatná částka v metadatech.', noItems: 'Nejsou žádné položky ITEM.', invalidType: 'Neznámý typ řádku.', invalidKind: 'Zadejte WORK nebo MATERIAL.', missingDescription: 'Chybí popis.', missingValues: 'Zkontrolujte množství, jednotku a cenu.', invalidPayer: 'Zkontrolujte plátce materiálu.', additionalIssue: 'U vícepráce zadejte YES nebo NO.', invalidTotal: 'Neplatná částka.', mismatch: 'Částka neodpovídá množství a ceně.', ambiguousSubtotal: 'Chybí skupina mezisoučtu.', legacy: 'Historický formát: klasifikace a chybějící údaje vyžadují kontrolu.', cached: 'Uložená hodnota může být zastaralá.', reviewType: 'Typ řádku vyžaduje kontrolu.', materialUnknown: 'Hodnota mat vyžaduje kontrolu; plátce nebyl určen.' },
}

function parseGoogleFileUrl(value: string): string | null {
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
    let id: string | null = null
    if (url.hostname === 'docs.google.com') {
      id = /^\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/(?:edit|view|preview|htmlview))?\/?$/.exec(url.pathname)?.[1] ?? null
    } else if (url.hostname === 'drive.google.com') {
      id = /^\/file\/d\/([A-Za-z0-9_-]+)(?:\/(?:view|preview|edit))?\/?$/.exec(url.pathname)?.[1] ?? null
      if (!id && (url.pathname === '/open' || url.pathname === '/uc')) {
        const ids = url.searchParams.getAll('id')
        if (ids.length === 1) id = ids[0]
      }
    }
    return id && /^[A-Za-z0-9_-]{10,200}$/.test(id) ? id : null
  } catch { return null }
}

function draftKey(userId: string, tenantId: string) {
  return userId && tenantId ? `renovation-os:import-url:${encodeURIComponent(userId)}:${encodeURIComponent(tenantId)}` : ''
}
function safeDraftUrl(value: string) {
  if (!parseGoogleFileUrl(value)) return false
  const url = new URL(value.trim())
  return [...url.searchParams.entries()].every(([key, parameter]) => key === 'id' ? parameter === parseGoogleFileUrl(value) : key === 'usp' ? ['sharing', 'drive_link'].includes(parameter) : key === 'gid' && /^\d+$/.test(parameter)) && (!url.hash || /^#gid=\d+$/.test(url.hash))
}
function readUrlDraft(key: string): string {
  try { const value = key ? localStorage.getItem(key) ?? '' : ''; return safeDraftUrl(value) ? value : '' } catch { return '' }
}
function writeUrlDraft(key: string, value: string) {
  try { if (!key) return; if (safeDraftUrl(value)) localStorage.setItem(key, value); else localStorage.removeItem(key) } catch { /* Storage may be unavailable. */ }
}
async function readLocalWorkbook(file: File, bytes?: ArrayBuffer): Promise<Sheet[]> {
  if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 10 * 1024 * 1024 || file.size === 0) throw new Error('invalid-file')
  return readXlsxFile(bytes ?? await file.arrayBuffer())
}
type XlsxImport = { file: File; bytes: ArrayBuffer; sheets: Sheet[]; sheetName: string; preview: ImportPreview; name: string; customer: string }
async function importLocalXlsx(client: ReturnType<typeof createClient>, tenantId: string, userId: string, input: XlsxImport) {
  if (!input.name.trim() || await verifiedUserId(client) !== userId) throw new Error('Authentication or project name invalid')
  const digest = await crypto.subtle.digest('SHA-256', input.bytes)
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  if (await verifiedUserId(client) !== userId) throw new Error('Session changed')
  const sourceSheets = input.preview.kind === 'canonical' ? input.sheets.filter(sheet => sheet.sheet === 'Project' || sheet.sheet === 'Items') : input.sheets.filter(sheet => sheet.sheet === input.sheetName)
  if (!sourceSheets.length || input.preview.kind === 'unsupported') throw new Error('Invalid source sheet')
  const rpc = client.rpc as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
  const result = await rpc.call(client, 'import_local_xlsx_stavba', { p_tenant_id: tenantId, p_file_sha256: hash, p_sheet_name: input.sheetName, p_project_name: input.name.trim(), p_customer_name: input.customer.trim() || null, p_source_payload: { file_name: input.file.name, sheet_name: input.sheetName, rows: sourceSheets.flatMap(sheet => sheet.data.map((values, index) => ({ sheet: sheet.sheet, row_number: index + 1, values }))), sheets: sourceSheets.map(sheet => ({ sheet: sheet.sheet, rows: sheet.data.map((values, index) => ({ row_number: index + 1, values })) })), estimate: input.preview.estimate || null, preview: input.preview } })
  if (result.error || !Array.isArray(result.data) || result.data.length !== 1) throw new Error('Import unconfirmed')
  const row: unknown = result.data[0]
  if (!row || typeof row !== 'object' || !('project_id' in row) || typeof row.project_id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(row.project_id) || !('was_created' in row) || typeof row.was_created !== 'boolean') throw new Error('Invalid import result')
  if (await verifiedUserId(client) !== userId) throw new Error('Session changed')
  return { id: row.project_id, created: row.was_created }
}
function ImportPreviewPanel({ language, mode, userId, tenantId, onImport, client }: { language: Language; mode: 'url' | 'xlsx'; userId: string; tenantId: string; onImport?: (input: XlsxImport) => Promise<void>; client?: ReturnType<typeof createClient> }) {
  const c = importCopy[language]
  const urlCopy = language === 'ua'
    ? { label: 'Посилання Google Sheets або файлу Google Drive', invalid: 'Некоректне посилання. Вставте повне посилання Google Sheets або файлу Google Drive.', connection: 'Файл має бути відкритий для всіх, хто має посилання (Поділитися → Усі, хто має посилання → Читач).', action: 'ЗНАЙТИ STAVBY', loading: 'Завантаження…', not_public: 'Файл закритий. У Google відкрийте Поділитися → «Усі, хто має посилання» і спробуйте ще раз.', not_found: 'Файл не знайдено. Перевірте посилання.', too_large: 'Файл більший за 10 МБ.', not_xlsx: 'Це не таблиця Excel чи Google Sheets.', unavailable: 'Google зараз не відповідає. Спробуйте ще раз.', clear: 'ОЧИСТИТИ', unsaved: 'Це посилання не зберігається як чернетка.' }
    : { label: 'Odkaz Google Sheets nebo souboru Google Drive', invalid: 'Neplatný odkaz. Vložte úplný odkaz na Google Sheets nebo soubor Google Drive.', connection: 'Soubor musí být sdílen „Kdokoli s odkazem“ (Sdílet → Kdokoli s odkazem → Čtenář).', action: 'NAJÍT STAVBY', loading: 'Načítání…', not_public: 'Soubor není veřejný. V Google nastavte Sdílet → „Kdokoli s odkazem“ a zkuste to znovu.', not_found: 'Soubor nenalezen. Zkontrolujte odkaz.', too_large: 'Soubor je větší než 10 MB.', not_xlsx: 'Nejde o tabulku Excel ani Google Sheets.', unavailable: 'Google teď neodpovídá. Zkuste to znovu.', clear: 'VYMAZAT', unsaved: 'Tento odkaz se neukládá jako koncept.' }
  const key = draftKey(userId, tenantId)
  const [sourceUrl, setSourceUrl] = useState(() => readUrlDraft(key))
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [selected, setSelected] = useState('')
  const [fileError, setFileError] = useState(false)
  const [urlState, setUrlState] = useState<'idle' | 'loading' | 'not_public' | 'not_found' | 'too_large' | 'not_xlsx' | 'unavailable'>('idle')
  const [fileData, setFileData] = useState<{ file: File; bytes: ArrayBuffer } | null>(null)
  const [confirmImport, setConfirmImport] = useState(false)
  const [importName, setImportName] = useState('')
  const [importCustomer, setImportCustomer] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState(false)
  const importLock = useRef(false)
  const importGeneration = useRef(0)
  const importDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const tracker = importGeneration; return () => { tracker.current++ } }, [])
  useEffect(() => { const dialog = importDialog.current; if (confirmImport && dialog && !dialog.open) dialog.showModal(); return () => { if (dialog?.open) dialog.close() } }, [confirmImport])
  const request = useRef(0)
  const localFile = useRef<HTMLInputElement>(null)
  const preview = selected ? previewSheet(sheets, selected) : null
  const issue = (key: string) => c[key === 'additional' ? 'additionalIssue' : key as keyof typeof c] ?? key
  const source = sheets.find(sheet => sheet.sheet === (preview?.kind === 'canonical' ? 'Items' : selected))
  const kindColumn = source?.data[0]?.findIndex(value => String(value ?? '').trim() === 'item_kind') ?? -1
  const workRows = preview?.rows.filter(row => row.type === 'ITEM' && (preview.kind !== 'canonical' || String(source?.data[row.number - 1]?.[kindColumn] ?? '').trim().toUpperCase() === 'WORK')) ?? []
  const reviewRows = preview?.rows.filter(row => row.issues.length > 0) ?? []
  const otherRows = preview?.rows.filter(row => row.issues.length === 0 && !workRows.includes(row)) ?? []
  const needsReview = !preview || preview.kind !== 'canonical' || preview.issues.length > 0 || reviewRows.length > 0
  const formatAmount = (value: string) => {
    if (!/^-?\d{1,12}(?:[.,]\d{1,2})?$/.test(value)) return value || c.missing
    const number = Number(value.replace(',', '.'))
    return Number.isFinite(number) ? new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', maximumFractionDigits: 2 }).format(number) : value
  }
  const sourceCells = (rowNumber: number) => (source?.data[rowNumber - 1] ?? []).map((value, index) => ({ label: String(source?.data[0]?.[index] ?? '').trim() || String(index + 1), value: value == null ? '' : String(value) })).filter(cell => cell.value !== '')
  async function loadFile(file: File | undefined) {
    const current = ++request.current
    setSheets([]); setSelected(''); setFileData(null); setFileError(false)
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 10 * 1024 * 1024 || file.size === 0) { setFileError(true); return }
    try {
      const bytes = await file.arrayBuffer()
      const data = await readLocalWorkbook(file, bytes)
      if (current === request.current) { setSheets(data); setFileData({ file, bytes }) }
    } catch { if (current === request.current) setFileError(true) }
  }
  async function loadUrl() {
    const id = parseGoogleFileUrl(sourceUrl)
    if (!id || !client) return
    const current = ++request.current
    setSheets([]); setSelected(''); setFileData(null); setFileError(false); setUrlState('loading')
    const kind = new URL(sourceUrl.trim()).hostname === 'docs.google.com' ? 'sheet' : 'drive'
    try {
      const { data, error } = await client.functions.invoke('import-google-sheet', { body: { kind, id } })
      if (current !== request.current) return
      if (error) {
        let code = 'unavailable'
        try { const context = (error as { context?: Response }).context; const json = context ? await context.json() as { error?: string } : null; if (json?.error && json.error in urlCopy) code = json.error } catch { /* keep generic */ }
        setUrlState(code as typeof urlState); return
      }
      const bytes = data instanceof Blob ? await data.arrayBuffer() : data instanceof ArrayBuffer ? data : null
      if (!bytes || bytes.byteLength === 0) { setUrlState('not_xlsx'); return }
      const file = new File([bytes], `google-${id}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const data2 = await readLocalWorkbook(file, bytes)
      if (current !== request.current) return
      setSheets(data2); setFileData({ file, bytes }); setUrlState('idle')
      const first = data2.find(sheet => previewSheet(data2, sheet.sheet).kind !== 'unsupported')
      if (first) setSelected(first.sheet)
    } catch { if (current === request.current) setUrlState('not_xlsx') }
  }
  return <section className="import-preview">{mode === 'xlsx' && <div className="section-heading"><div><h2>{c.title}</h2><p>{c.intro}</p></div></div>}
    {mode === 'url' && <><div className="import-controls import-url"><label>{urlCopy.label}<input type="url" value={sourceUrl} onChange={event => { const value = event.target.value; setSourceUrl(value); writeUrlDraft(key, value); request.current++; setSheets([]); setSelected(''); setFileError(false); if (localFile.current) localFile.current.value = '' }} aria-invalid={sourceUrl.trim() !== '' && !parseGoogleFileUrl(sourceUrl)} aria-describedby={sourceUrl.trim() && !parseGoogleFileUrl(sourceUrl) ? 'source-url-status' : undefined} /></label><button type="button" className="new-project-button import-gate-button" disabled={!parseGoogleFileUrl(sourceUrl) || urlState === 'loading' || !client} aria-describedby="source-url-connection" onClick={() => void loadUrl()}>{urlState === 'loading' ? urlCopy.loading : urlCopy.action}</button><button type="button" className="details-button" onClick={() => { setSourceUrl(''); writeUrlDraft(key, '') }} disabled={!sourceUrl}>{urlCopy.clear}</button></div>
    {sourceUrl.trim() !== '' && !parseGoogleFileUrl(sourceUrl) && <p id="source-url-status" className="import-error" role="alert">{urlCopy.invalid}</p>}{sourceUrl.trim() !== '' && !safeDraftUrl(sourceUrl) && <p className="import-warning">{urlCopy.unsaved}</p>}<p id="source-url-connection" className="import-warning">{urlCopy.connection}</p>{urlState !== 'idle' && urlState !== 'loading' && <p className="import-error" role="alert">{urlCopy[urlState]}</p>}</>}
    {mode === 'url' && sheets.length > 0 && <div className="import-controls"><label>{c.sheet}<select value={selected} onChange={event => setSelected(event.target.value)}><option value="">{c.choose}</option>{sheets.map(sheet => <option key={sheet.sheet} value={sheet.sheet}>{sheet.sheet}{previewSheet(sheets, sheet.sheet).kind === 'unsupported' ? c.notEstimateMark : ''}</option>)}</select></label></div>}
    {mode === 'xlsx' && <div className="import-controls"><label>{c.file}<input ref={localFile} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => void loadFile(event.target.files?.[0])} /></label>{sheets.length > 0 && <label>{c.sheet}<select value={selected} onChange={event => setSelected(event.target.value)}><option value="">{c.choose}</option>{sheets.map(sheet => <option key={sheet.sheet} value={sheet.sheet}>{sheet.sheet}{previewSheet(sheets, sheet.sheet).kind === 'unsupported' ? c.notEstimateMark : ''}</option>)}</select></label>}</div>}
    {fileError && <p className="import-error" role="alert">{c.error}</p>}
    {preview && <div className="import-result">
      <div className="import-meta import-summary">{[[c.project, preview.name], [c.sourceSheet, selected], [c.estimate, formatAmount(preview.estimate)], [c.candidates, String(workRows.length)], [c.reviewCount, String(reviewRows.length)], [c.readiness, needsReview ? c.needsReview : c.previewOnly]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value || c.missing}</strong></div>)}</div>
      {preview.kind !== 'unsupported' && fileData && onImport && <button type="button" className="new-project-button" onClick={() => { setImportName(preview.name); setImportCustomer(preview.customer); setImportError(false); setConfirmImport(true) }}>{language === 'ua' ? 'СТВОРИТИ STAVBU' : 'VYTVOŘIT STAVBU'}</button>}
      <p className="import-warning">{c.disclaimer}</p>
      {preview.issues.length > 0 && <ul className="import-issues">{preview.issues.map((key, i) => <li key={`${key}-${i}`}>{issue(key)}</li>)}</ul>}
      <section className="import-section"><h3>{c.workItems}</h3>{workRows.length === 0 ? <p>{c.noWork}</p> : <div className="import-table-wrap"><table className="import-table"><thead><tr><th scope="col">{c.description}</th><th scope="col">{c.quantity}</th><th scope="col">{c.unit}</th><th scope="col">{c.price}</th><th scope="col">{c.total}</th></tr></thead><tbody>{workRows.map(row => <tr key={row.number}><td data-label={c.description}><strong>{row.description || c.missing}</strong><small>{c.row} {row.number}</small><details><summary>{c.sourceValues}</summary><dl className="source-values">{sourceCells(row.number).map((cell, i) => <div key={i}><dt>{cell.label}</dt><dd>{cell.value}</dd></div>)}</dl></details></td><td data-label={c.quantity}>{row.quantity || '—'}</td><td data-label={c.unit}>{row.unit || '—'}</td><td data-label={c.price}>{row.price ? formatAmount(row.price) : '—'}</td><td data-label={c.total}>{row.total ? formatAmount(row.total) : '—'}</td></tr>)}</tbody></table></div>}<p className="import-warning">{c.sourceOnly}</p></section>
      <section className="import-section"><h3>{c.reviewTitle}</h3>{reviewRows.length === 0 ? <p>{c.noReview}</p> : <div className="import-rows">{reviewRows.map(row => <article className="import-row" key={row.number}><div className="import-row-heading"><strong>{c.row} {row.number}</strong><span>{row.type}</span></div><p>{row.description || c.missing}</p><ul>{row.issues.map((key, i) => <li key={`${key}-${i}`}>{issue(key)}</li>)}</ul><details><summary>{c.sourceValues}</summary><dl className="source-values">{sourceCells(row.number).map((cell, i) => <div key={i}><dt>{cell.label}</dt><dd>{cell.value}</dd></div>)}</dl></details></article>)}</div>}</section>
      {otherRows.length > 0 && <details className="import-section"><summary>{c.otherRows} ({otherRows.length})</summary><div className="import-rows">{otherRows.map(row => <article className="import-row" key={row.number}><div className="import-row-heading"><strong>{c.row} {row.number}</strong><span>{row.type}</span></div><p>{row.description || c.missing}</p><dl className="source-values">{sourceCells(row.number).map((cell, i) => <div key={i}><dt>{cell.label}</dt><dd>{cell.value}</dd></div>)}</dl></article>)}</div></details>}
    </div>}
    {confirmImport && preview && fileData && onImport && <dialog ref={importDialog} className="delete-dialog import-dialog" aria-labelledby="xlsx-confirm-title" onCancel={event => { event.preventDefault(); if (!importBusy) setConfirmImport(false) }}><h2 id="xlsx-confirm-title">{language === 'ua' ? 'Створити STAVBU' : 'Vytvořit stavbu'}</h2><form onSubmit={event => { event.preventDefault(); if (importLock.current || !importName.trim()) return; importLock.current = true; setImportBusy(true); setImportError(false); const current = importGeneration.current; void onImport({ ...fileData, sheets, sheetName: selected, preview, name: importName, customer: importCustomer }).catch(() => { if (importGeneration.current === current) setImportError(true) }).finally(() => { importLock.current = false; if (importGeneration.current === current) setImportBusy(false) }) }}><label>{language === 'ua' ? 'Назва об’єкта' : 'Název stavby'}<input value={importName} required autoFocus disabled={importBusy} onChange={event => setImportName(event.target.value)} /></label><label>{language === 'ua' ? 'Клієнт (необов’язково)' : 'Zákazník (nepovinné)'}<input value={importCustomer} disabled={importBusy} onChange={event => setImportCustomer(event.target.value)} /></label><p>{c.sourceSheet}: <strong>{selected}</strong></p><p>{c.estimate}: <strong>{formatAmount(preview.estimate)}</strong></p><p>{c.disclaimer}</p>{importError && <p role="alert">{language === 'ua' ? 'Не вдалося підтвердити імпорт. Перевірте з’єднання та спробуйте ще раз.' : 'Import se nepodařilo potvrdit. Zkontrolujte připojení a zkuste to znovu.'}</p>}<div className="delete-dialog-actions"><button type="button" className="details-button" disabled={importBusy} onClick={() => setConfirmImport(false)}>{language === 'ua' ? 'СКАСУВАТИ' : 'ZRUŠIT'}</button><button type="submit" className="new-project-button" disabled={importBusy || !importName.trim()}>{language === 'ua' ? 'СТВОРИТИ' : 'VYTVOŘIT'}</button></div></form></dialog>}
  </section>
}

export type Project = { id: string; tenant_id: string; name: string; customer_name: string | null; state: string; archived_at?: string | null; archive_revision?: number }
type ProjectTable = {
  select: (columns: string) => { eq: (column: string, value: string) => { order: (column: string, options: { ascending: boolean }) => PromiseLike<{ data: unknown; error: unknown }>; eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> } } }
  insert: (value: { tenant_id: string; name: string; customer_name: string | null }) => { select: (columns: string) => { single: () => PromiseLike<{ data: unknown; error: unknown }> } }
  delete: () => { eq: (column: string, value: string) => { eq: (column: string, value: string) => { eq: (column: string, value: string) => { select: (columns: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> } } } } }
}
const projectColumns = 'id,tenant_id,name,customer_name,state'
const projectLifecycleColumns = `${projectColumns},archived_at,archive_revision`
function projectRecord(data: unknown, tenantId: string): Project {
  if (!data || typeof data !== 'object' || !('id' in data) || typeof data.id !== 'string' || !data.id || !('tenant_id' in data) || data.tenant_id !== tenantId || !('name' in data) || typeof data.name !== 'string' || !('customer_name' in data) || (data.customer_name !== null && typeof data.customer_name !== 'string') || !('state' in data) || typeof data.state !== 'string') throw new Error('Invalid project')
  if ('archived_at' in data && data.archived_at !== null && typeof data.archived_at !== 'string') throw new Error('Invalid archive marker')
  if ('archive_revision' in data && (typeof data.archive_revision !== 'number' || !Number.isSafeInteger(data.archive_revision) || data.archive_revision < 0)) throw new Error('Invalid archive revision')
  return { id: data.id, tenant_id: tenantId, name: data.name, customer_name: data.customer_name, state: data.state, ...('archived_at' in data ? { archived_at: data.archived_at as string | null } : {}), ...('archive_revision' in data ? { archive_revision: data.archive_revision as number } : {}) }
}
export async function listProjects(client: ReturnType<typeof createClient>, tenantId: string, includeArchived = false): Promise<Project[]> {
  const table = client.from('projects') as unknown as ProjectTable
  let { data, error } = await table.select(projectLifecycleColumns).eq('tenant_id', tenantId).order('created_at', { ascending: false })
  // Cloud may not yet have the reviewed lifecycle migration; preserve existing reads.
  if (error && typeof error === 'object' && 'code' in error && error.code === '42703') {
    ;({ data, error } = await table.select(projectColumns).eq('tenant_id', tenantId).order('created_at', { ascending: false }))
  }
  if (error || !Array.isArray(data)) throw new Error('Project list unavailable')
  const projects = data.map(row => projectRecord(row, tenantId))
  return includeArchived ? projects : projects.filter(project => !project.archived_at)
}
async function changeProjectLifecycle(client: ReturnType<typeof createClient>, project: Project, action: 'archive' | 'restore') {
  if (project.archive_revision === undefined || project.archived_at === undefined) throw new Error('Archive unavailable')
  const rpc = client.rpc as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
  const result = await rpc.call(client, 'change_project_lifecycle', { p_project_id: project.id, p_action: action, p_expected_revision: project.archive_revision })
  if (result.error) throw result.error
  const row = Array.isArray(result.data) && result.data.length === 1 ? result.data[0] : null
  if (!row || typeof row !== 'object' || !('id' in row) || row.id !== project.id || !('state' in row) || row.state !== project.state || !('archived_at' in row) || (row.archived_at !== null && typeof row.archived_at !== 'string') || !('archive_revision' in row) || typeof row.archive_revision !== 'number' || !Number.isSafeInteger(row.archive_revision) || row.archive_revision < project.archive_revision || (action === 'archive' ? row.archived_at === null : row.archived_at !== null)) throw new Error('Archive change unconfirmed')
}
async function readProject(client: ReturnType<typeof createClient>, tenantId: string, id: string): Promise<Project> {
  const table = client.from('projects') as unknown as ProjectTable
  const { data, error } = await table.select(projectColumns).eq('tenant_id', tenantId).eq('id', id).maybeSingle()
  if (error) throw new Error('Project unavailable')
  const project = projectRecord(data, tenantId)
  if (project.id !== id) throw new Error('Unexpected project')
  return project
}
async function createProject(client: ReturnType<typeof createClient>, tenantId: string, name: string, customer: string): Promise<Project> {
  if (!name.trim()) throw new Error('Name required')
  const table = client.from('projects') as unknown as ProjectTable
  const { data, error } = await table.insert({ tenant_id: tenantId, name: name.trim(), customer_name: customer.trim() || null }).select(projectColumns).single()
  if (error) throw new Error('Create unconfirmed')
  return projectRecord(data, tenantId)
}

async function deleteProject(client: ReturnType<typeof createClient>, tenantId: string, userId: string, project: Project): Promise<void> {
  if (project.tenant_id !== tenantId || project.state !== 'DRAFT' || await verifiedUserId(client) !== userId) throw new Error('Project is not eligible for deletion')
  const table = client.from('projects') as unknown as ProjectTable
  const { data, error } = await table.delete().eq('tenant_id', tenantId).eq('id', project.id).eq('state', 'DRAFT').select(projectColumns).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('No project was deleted; it may no longer be eligible')
  const deleted = projectRecord(data, tenantId)
  if (deleted.id !== project.id || deleted.state !== 'DRAFT') throw new Error('Deletion response did not match the selected project')
}

function DeleteProjectDialog({ project, language, busy, error, eligible, onCancel, onConfirm }: { project: Project; language: Language; busy: boolean; error: string | null; eligible: boolean; onCancel: () => void; onConfirm: () => void }) {
  const backdrop = useBackdropDismiss(() => { if (!busy) onCancel() })
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  const ua = language === 'ua'
  return <dialog {...backdrop} ref={dialog} className="delete-dialog" aria-labelledby="delete-project-title" aria-describedby="delete-project-description" onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}>
    <div className="project-delete-heading"><h2 id="delete-project-title">{ua ? 'ВИДАЛИТИ STAVBA?' : 'SMAZAT STAVBU?'}</h2><button type="button" className="modal-close" disabled={busy} onClick={onCancel} aria-label={ua ? 'Закрити' : 'Zavřít'}><span aria-hidden="true">×</span></button></div>
    <p id="delete-project-description">{ua ? 'Ви збираєтеся видалити' : 'Chystáte se smazat'} «<strong>{project.name}</strong>».</p>
    <p>{ua ? 'Разом із STAVBA будуть назавжди видалені її імпортовані Excel-дані та робочий кошторис, якщо вони існують. Дію неможливо скасувати.' : 'Spolu se stavbou budou trvale smazána její importovaná data Excelu a pracovní rozpočet, pokud existují. Tuto akci nelze vrátit.'}</p>
    {!eligible && <p role="alert">{ua ? 'Видалити можна лише чернетку своєї компанії.' : 'Smazat lze pouze koncept vlastní společnosti.'}</p>}{error && <p role="alert">{error}</p>}
    <div className="delete-dialog-actions"><button type="button" className="details-button" autoFocus disabled={busy} onClick={onCancel}>{ua ? 'СКАСУВАТИ' : 'ZRUŠIT'}</button><button type="button" className="delete-project-button" disabled={busy || !eligible} onClick={onConfirm}>{busy ? (ua ? 'Видалення…' : 'Mazání…') : (ua ? 'ВИДАЛИТИ' : 'SMAZAT')}</button></div>
  </dialog>
}

function ProjectCardActions({ project, language, busy, onOpen, onDelete, onArchive }: { project: Project; language: Language; busy: boolean; onOpen: (id: string) => void; onDelete: (project: Project) => void; onArchive: (project: Project) => void }) {
  const ua = language === 'ua'
  return <div className="project-card-actions"><button type="button" className="project-card-action" disabled={busy} aria-label={ua ? 'Відкрити STAVBA' : 'Otevřít STAVBU'} title={project.name} onClick={() => onOpen(project.id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20 20 4M5 4h15v15" /></svg></button><div className="project-card-secondary"><button type="button" className="project-card-action project-card-archive" disabled={busy || project.archived_at === undefined || project.archive_revision === undefined || project.archived_at !== null} aria-label={project.archived_at === undefined ? (ua ? 'Архівування недоступне: оновлення бази не застосовано' : 'Archivace není dostupná: aktualizace databáze nebyla použita') : (ua ? 'Архівувати STAVBA' : 'Archivovat STAVBU')} title={project.archived_at === undefined ? (ua ? 'Архівування недоступне: оновлення бази не застосовано' : 'Archivace není dostupná: aktualizace databáze nebyla použita') : (ua ? 'Архівувати об’єкт' : 'Archivovat stavbu')} onClick={() => onArchive(project)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="4" rx="1" /><path d="M5 7v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7M10 12h4" /></svg></button><button type="button" className="project-card-action project-card-delete" disabled={busy || project.state !== 'DRAFT' || !!project.archived_at} aria-label={ua ? 'Видалити STAVBA' : 'Smazat STAVBU'} title={ua ? "Видалити об'єкт" : 'Smazat stavbu'} onClick={() => onDelete(project)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 10v6M14 10v6" /></svg></button></div></div>
}

type CreationMethod = 'manual' | 'url' | 'xlsx'
function CreationChoices({ language, selected, onSelect }: { language: Language; selected: CreationMethod | null; onSelect: (method: CreationMethod) => void }) {
  const choices: { method: CreationMethod; title: string; description: string }[] = language === 'ua' ? [
    { method: 'manual', title: 'СТВОРИТИ ВРУЧНУ', description: 'Заповніть дані об’єкта вручну.' },
    { method: 'url', title: 'ІМПОРТ ЗА ПОСИЛАННЯМ', description: 'Вставте посилання на Google Sheets або Excel-файл у Google Drive.' },
    { method: 'xlsx', title: 'ЗАВАНТАЖИТИ EXCEL', description: 'Імпортуйте дані з файлу .xlsx.' },
  ] : [
    { method: 'manual', title: 'VYTVOŘIT RUČNĚ', description: 'Vyplňte údaje o stavbě ručně.' },
    { method: 'url', title: 'IMPORTOVAT ODKAZEM', description: 'Vložte odkaz na Google Sheets nebo soubor Excel na Google Drive.' },
    { method: 'xlsx', title: 'NAHRÁT EXCEL', description: 'Importujte data ze souboru .xlsx.' },
  ]
  return <div className="creation-methods" role="group" aria-label={language === 'ua' ? 'Спосіб створення' : 'Způsob vytvoření'}>{choices.map(({ method, title, description }) => <button type="button" key={method} data-method={method} aria-pressed={selected === method} onClick={() => onSelect(method)}><span className="creation-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{method === 'url' ? <><path d="M10 13a5 5 0 0 0 7.1 0l2.1-2.1a5 5 0 0 0-7.1-7.1L11 5" /><path d="M14 11a5 5 0 0 0-7.1 0l-2.1 2.1a5 5 0 0 0 7.1 7.1L13 19" /></> : <><path d="M6 3h8l4 4v14H6zM14 3v4h4" />{method === 'manual' ? <path d="M12 10v7m-3.5-3.5h7" /> : <path d="m9 10 5 7m0-7-5 7" />}</>}</svg></span><span className="creation-card-copy"><strong>{title}</strong><span>{description}</span></span><span className="creation-chevron" aria-hidden="true">›</span></button>)}</div>
}

export function ProjectCard({ project, language, color, client, tenantId, busy = false, onOpen, onDelete, onArchive, children }: { project: Project; language: Language; color: string | undefined; client?: ReturnType<typeof createClient>; tenantId?: string; busy?: boolean; onOpen: (id: string) => void; onDelete: (project: Project) => void; onArchive: (project: Project) => void; children?: React.ReactNode }) {
  const [summary, setSummary] = useState<{ tenantId: string; projectId: string; figures: PortfolioFigures } | null>(null)
  useEffect(() => {
    let current = true
    if (!client || !tenantId || project.tenant_id !== tenantId) return
    readWorkingEstimate(client, tenantId, project.id).then(({ document }) => { if (current) setSummary({ tenantId, projectId: project.id, figures: portfolioFigures(document) }) }).catch(() => { if (current) setSummary(null) })
    return () => { current = false }
  }, [client, tenantId, project.id, project.tenant_id])
  const ua = language === 'ua'
  // The persisted contract price is a draft with no confirmation metadata;
  // no canonical payroll ledger exists. Do not label either as confirmed.
  const cost = summary && summary.tenantId === tenantId && summary.projectId === project.id ? summary.figures.cost : null
  return <article className="project-card saved-project unified-project-card" style={{ backgroundColor: color }}><h2>{project.name}</h2><div className="project-financial-summary"><div className="project-financial-primary"><span>{ua ? 'ПЛАНОВА СУМА' : 'PLÁNOVANÁ ČÁSTKA'}</span><strong>—</strong></div><div className="project-financial-grid"><div><span>{ua ? 'ПЛАНОВИЙ ПРИБУТОК' : 'PLÁNOVANÝ ZISK'}</span><strong>—</strong></div><div><span>{ua ? 'ВИТРАТИ' : 'NÁKLADY'}</span><strong>{cost === null ? '—' : money(cost)}</strong></div></div><div className="project-financial-wages"><span>{ua ? 'З них зарплати' : 'Z toho mzdy'}</span><strong>—</strong></div><small>{ua ? 'Дані неповні' : 'Neúplné údaje'}</small></div><ProjectCardActions project={project} language={language} busy={busy} onOpen={onOpen} onDelete={onDelete} onArchive={onArchive} />{children}</article>
}

const briefFields = ['customer_contact', 'project_address', 'project_type', 'work_description', 'measurements', 'customer_budget', 'customer_budget_currency', 'material_purchasing_responsibility', 'delivery_responsibility', 'requested_start_date', 'requested_end_date'] as const
type BriefField = typeof briefFields[number]
type BriefForm = Record<BriefField, string> & { area_m2: string; rooms: string }

function briefForm(row: Record<string, unknown>): BriefForm {
  const measurements = row.measurements as Record<string, unknown> | null
  return { ...Object.fromEntries(briefFields.map(key => [key, row[key] == null ? '' : key === 'measurements' ? JSON.stringify(row[key]) : String(row[key])])), area_m2: measurements?.area_m2 == null ? '' : String(measurements.area_m2), rooms: measurements?.rooms == null ? '' : String(measurements.rooms) } as BriefForm
}
function validBriefRow(value: unknown, project: Project): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return row.id === project.id && row.tenant_id === project.tenant_id && typeof row.brief_revision === 'number' && Number.isSafeInteger(row.brief_revision) && row.brief_revision >= 0 && briefFields.every(key => {
    const item = row[key]
    if (item === null) return true
    if (key === 'measurements') return typeof item === 'object' && !Array.isArray(item)
    if (key === 'customer_budget') return typeof item === 'number' && Number.isFinite(item)
    return typeof item === 'string'
  })
}
// measurements.room_area_calculator_v1 stores exact user-entered dimension strings.
type RoomAreaRow = { name: string; length: string; width: string; [key: string]: unknown }
function roomDimension(value: string): bigint | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if (!match || match[1].length > 8) return null
  const n = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))
  return n > 0n ? n : null
}
function areaText(units: bigint): string {
  const fraction = (units % 10000n).toString().padStart(4, '0').replace(/0+$/, '')
  return `${units / 10000n}${fraction ? `.${fraction}` : ''}`
}
function RoomAreaDialog({ measurements, language, onCancel, onApply }: { measurements: string; language: Language; onCancel: () => void; onApply: (rows: RoomAreaRow[], area: string) => void }) {
  const ua = language === 'ua'
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useBackdropDismiss(onCancel)
  const stored = (measurements ? JSON.parse(measurements) : {}).room_area_calculator_v1
  const compatible = stored === undefined || (stored && typeof stored === 'object' && !Array.isArray(stored) && Array.isArray(stored.rows) && stored.rows.every((row: unknown) => row && typeof row === 'object' && !Array.isArray(row) && ['name', 'length', 'width'].every(key => typeof (row as Record<string, unknown>)[key] === 'string')))
  const [rows, setRows] = useState<RoomAreaRow[]>(() => compatible && stored ? stored.rows.map((row: RoomAreaRow) => ({ ...row })) : [])
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); return () => { if (element?.open) element.close() } }, [])
  const values = rows.map(row => { const length = roomDimension(row.length), width = roomDimension(row.width); return row.name.trim() && length !== null && width !== null ? length * width : null })
  const total = values.reduce<bigint>((sum, value) => sum + (value ?? 0n), 0n)
  const valid = compatible && rows.length > 0 && values.every(value => value !== null) && total <= 10000000000000n
  const labels = ua ? { title: 'КАЛЬКУЛЯТОР ПЛОЩІ', name: 'Назва кімнати', length: 'Довжина (м)', width: 'Ширина (м)', area: 'Площа кімнати', add: '+ ДОДАТИ КІМНАТУ', remove: 'Видалити кімнату', total: 'Загальна площа', invalid: 'Заповніть назву та додатні розміри (до двох знаків після коми).', collision: 'Збережені дані калькулятора мають невідомий формат.', empty: 'Додайте кімнату.' } : { title: 'KALKULAČKA PLOCHY', name: 'Název místnosti', length: 'Délka (m)', width: 'Šířka (m)', area: 'Plocha místnosti', add: '+ PŘIDAT MÍSTNOST', remove: 'Odstranit místnost', total: 'Celková plocha', invalid: 'Vyplňte název a kladné rozměry (nejvýše dvě desetinná místa).', collision: 'Uložená data kalkulačky mají neznámý formát.', empty: 'Přidejte místnost.' }
  return <dialog {...backdrop} ref={dialog} className="estimate-calc-dialog room-area-dialog" aria-labelledby="room-area-title" onChange={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); onCancel() }}>
    <div className="estimate-dialog-heading"><h2 id="room-area-title">{labels.title}</h2><button type="button" className="modal-close" onClick={onCancel} aria-label={ua ? 'Закрити' : 'Zavřít'} autoFocus><span aria-hidden="true">×</span></button></div>
    {!compatible ? <p role="alert">{labels.collision}</p> : <><div className="room-area-rows">{rows.map((row, index) => <section className="room-area-row" key={index}><div className="estimate-dialog-heading"><strong>{ua ? 'Кімната' : 'Místnost'} {index + 1}</strong><button type="button" className="details-button" aria-label={`${labels.remove} ${index + 1}`} onClick={() => setRows(previous => previous.filter((_, i) => i !== index))}>{labels.remove}</button></div><div className="estimate-dialog-fields">{(['name', 'length', 'width'] as const).map(field => <label key={field}>{labels[field]}<input aria-label={`${labels[field]} ${index + 1}`} inputMode={field === 'name' ? undefined : 'decimal'} value={row[field]} aria-invalid={field === 'name' ? !row.name.trim() : roomDimension(row[field]) === null} onChange={event => { const value = event.target.value; setRows(previous => previous.map((item, i) => i === index ? { ...item, [field]: value } : item)) }} /></label>)}</div><p>{labels.area}: <strong>{values[index] === null ? '—' : `${areaText(values[index]!)} m²`}</strong></p></section>)}</div>{!rows.length && <p>{labels.empty}</p>}<button type="button" className="details-button" onClick={() => setRows(previous => [...previous, { name: '', length: '', width: '' }])}>{labels.add}</button>{rows.length > 0 && !valid && <p role="status">{labels.invalid}</p>}<div className="estimate-dialog-result"><span>{labels.total}</span><strong>{values.every(value => value !== null) && rows.length ? `${areaText(total)} m²` : '—'}</strong></div></>}
    <CalculatorDialogActions language={language} canApply={!!valid} onCancel={onCancel} onApply={() => onApply(rows, areaText(total))} />
  </dialog>
}
function briefSnapshot(form: BriefForm): Record<string, unknown> {
  let measurements: Record<string, unknown> | null = null
  if (form.measurements) measurements = JSON.parse(form.measurements) as Record<string, unknown>
  const area = form.area_m2.trim().replace(',', '.')
  const rooms = form.rooms.trim()
  if (area && (!/^\d+(?:\.\d{1,4})?$/.test(area) || !Number.isFinite(Number(area)) || Number(area) <= 0 || (!/^\d+(?:\.\d{1,2})?$/.test(area) && String(measurements?.area_m2) !== area))) throw new Error()
  if (rooms && (!/^\d+$/.test(rooms) || !Number.isSafeInteger(Number(rooms)))) throw new Error()
  for (const [key, value] of [['area_m2', area], ['rooms', rooms]] as const) {
    const original = measurements?.[key]
    if (value === (original == null ? '' : String(original))) continue
    if (value) { measurements ??= {}; measurements[key] = Number(value) }
    else if (measurements) delete measurements[key]
  }
  if (form.customer_budget && (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(form.customer_budget) || Number(form.customer_budget) > Number.MAX_SAFE_INTEGER / 100)) throw new Error()
  if (form.customer_budget_currency && !/^[A-Z]{3}$/.test(form.customer_budget_currency)) throw new Error()
  if (form.requested_start_date && form.requested_end_date && form.requested_end_date < form.requested_start_date) throw new Error()
  return Object.fromEntries(briefFields.map(key => [key, key === 'measurements' ? measurements : key === 'customer_budget' ? (form[key] === '' ? null : Number(form[key])) : form[key] === '' ? null : form[key]]))
}
/* Read-only brief values for the object screen (OBJECT-PARITY-01); same query and validation as OrderDetails. */
function briefValues(form: BriefForm): BriefValues {
  return { customer_contact: form.customer_contact, project_address: form.project_address, area_m2: form.area_m2, rooms: form.rooms, material_purchasing_responsibility: form.material_purchasing_responsibility, delivery_responsibility: form.delivery_responsibility, requested_start_date: form.requested_start_date, requested_end_date: form.requested_end_date, customer_budget: form.customer_budget, customer_budget_currency: form.customer_budget_currency }
}
export async function readProjectBrief(client: ReturnType<typeof createClient>, project: Project): Promise<BriefValues> {
  const table = client.from('projects') as unknown as ProjectTable
  const { data, error } = await table.select(`id,tenant_id,brief_revision,${briefFields.join(',')}`).eq('tenant_id', project.tenant_id).eq('id', project.id).maybeSingle()
  if (error || !validBriefRow(data, project)) throw new Error('Brief unavailable')
  return briefValues(briefForm(data))
}
/* Saves only the fields in `patch` through the existing save_project_brief RPC (no migration).
   The RPC replaces the whole brief, so the current row is read first and the patch is merged over it:
   project type, work description and the other measurements keys are preserved.
   Throws Error('invalid' | 'conflict' | 'error'). */
export type BriefPatch = Partial<BriefValues>
export async function saveProjectBriefPatch(client: ReturnType<typeof createClient>, project: Project, patch: BriefPatch): Promise<BriefValues> {
  const table = client.from('projects') as unknown as ProjectTable
  const { data: row, error: readError } = await table.select(`id,tenant_id,brief_revision,${briefFields.join(',')}`).eq('tenant_id', project.tenant_id).eq('id', project.id).maybeSingle()
  if (readError || !validBriefRow(row, project)) throw new Error('error')
  const revision = row.brief_revision as number
  const form = { ...briefForm(row), ...patch } as BriefForm
  let snapshot: Record<string, unknown>
  try { snapshot = briefSnapshot(form) } catch { throw new Error('invalid') }
  const rpc = client.rpc as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }>
  const { data, error } = await rpc.call(client, 'save_project_brief', { p_tenant_id: project.tenant_id, p_project_id: project.id, p_expected_revision: revision, p_brief: snapshot })
  if (error) throw new Error(error.code === '40001' ? 'conflict' : error.code === '22023' ? 'invalid' : 'error')
  if (!validBriefRow(data, project) || data.brief_revision !== revision + 1) throw new Error('error')
  return briefValues(briefForm(data))
}
/* Name and customer through save_project_identity (owner only, tenant-scoped). Throws Error('invalid' | 'error'). */
export async function saveProjectIdentity(client: ReturnType<typeof createClient>, project: Project, name: string, customer: string): Promise<{ name: string; customer_name: string | null }> {
  const rpc = client.rpc as unknown as (fn: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }>
  const { data, error } = await rpc.call(client, 'save_project_identity', { p_tenant_id: project.tenant_id, p_project_id: project.id, p_name: name, p_customer_name: customer })
  if (error) throw new Error(error.code === '22023' ? 'invalid' : 'error')
  const row = data as { id?: unknown; tenant_id?: unknown; name?: unknown; customer_name?: unknown } | null
  if (!row || row.id !== project.id || row.tenant_id !== project.tenant_id || typeof row.name !== 'string') throw new Error('error')
  return { name: row.name, customer_name: typeof row.customer_name === 'string' ? row.customer_name : null }
}
export function OrderDetails({ project, language, client, onBudget }: { project: Project; language: Language; client: ReturnType<typeof createClient>; onBudget?: (value: ProjectBriefSummary | null) => void }) {
  const ua = language === 'ua'
  const [form, setForm] = useState<BriefForm | null>(null)
  const [revision, setRevision] = useState<number | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'success' | 'error' | 'conflict' | 'invalid'>('loading')
  const lock = useRef(false)
  const [areaOpen, setAreaOpen] = useState(false)
  const [briefOpen, setBriefOpen] = useState(false)
  const briefBodyId = useId()
  const briefFormId = useId()
  useEffect(() => {
    let live = true
    setForm(null); setRevision(null); setStatus('loading'); setAreaOpen(false)
    const table = client.from('projects') as unknown as ProjectTable
    void Promise.resolve(table.select(`id,tenant_id,brief_revision,${briefFields.join(',')}`).eq('tenant_id', project.tenant_id).eq('id', project.id).maybeSingle()).then(({ data, error }) => {
      if (!live) return
      if (error || !validBriefRow(data, project)) { setStatus('error'); return }
      setForm(briefForm(data)); setRevision(data.brief_revision as number); setStatus('success'); onBudget?.({ projectId: project.id, amount: data.customer_budget == null ? '' : String(data.customer_budget), currency: String(data.customer_budget_currency ?? ''), area: briefForm(data).area_m2, rooms: briefForm(data).rooms, address: String(data.project_address ?? ''), purchaser: String(data.material_purchasing_responsibility ?? ''), delivery: String(data.delivery_responsibility ?? ''), start: String(data.requested_start_date ?? ''), end: String(data.requested_end_date ?? '') })
    }).catch(() => { if (live) setStatus('error') })
    return () => { live = false }
  }, [client, project.id, project.tenant_id])
  const labels: Record<BriefField, string> = ua
    ? { customer_contact: 'Контакт клієнта', project_address: 'Адреса об’єкта', project_type: 'Тип об’єкта', work_description: 'Опис робіт', measurements: 'Заміри (об’єкт JSON)', customer_budget: 'Бюджет клієнта', customer_budget_currency: 'Валюта бюджету (код)', material_purchasing_responsibility: 'Закупівля матеріалів — відповідальний', delivery_responsibility: 'Доставка — відповідальний', requested_start_date: 'Бажана дата початку', requested_end_date: 'Бажана дата завершення' }
    : { customer_contact: 'Kontakt na zákazníka', project_address: 'Adresa stavby', project_type: 'Typ stavby', work_description: 'Popis prací', measurements: 'Rozměry (objekt JSON)', customer_budget: 'Rozpočet zákazníka', customer_budget_currency: 'Měna rozpočtu (kód)', material_purchasing_responsibility: 'Odpovědnost za nákup materiálu', delivery_responsibility: 'Odpovědnost za dopravu', requested_start_date: 'Požadované datum zahájení', requested_end_date: 'Požadované datum dokončení' }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form || revision === null || lock.current || status === 'conflict' || status === 'success') return
    let snapshot: Record<string, unknown>
    try { snapshot = briefSnapshot(form) } catch { setStatus('invalid'); return }
    lock.current = true; setStatus('saving')
    try {
      const rpc = client.rpc as unknown as (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }>
      const { data, error } = await rpc.call(client, 'save_project_brief', { p_tenant_id: project.tenant_id, p_project_id: project.id, p_expected_revision: revision, p_brief: snapshot })
      if (error) { setStatus(error.code === '40001' ? 'conflict' : 'error'); return }
      if (!validBriefRow(data, project) || data.brief_revision !== revision + 1) { setStatus('error'); return }
      setForm(briefForm(data)); setRevision(data.brief_revision as number); setStatus('success'); onBudget?.({ projectId: project.id, amount: data.customer_budget == null ? '' : String(data.customer_budget), currency: String(data.customer_budget_currency ?? ''), area: briefForm(data).area_m2, rooms: briefForm(data).rooms, address: String(data.project_address ?? ''), purchaser: String(data.material_purchasing_responsibility ?? ''), delivery: String(data.delivery_responsibility ?? ''), start: String(data.requested_start_date ?? ''), end: String(data.requested_end_date ?? '') })
    } catch { setStatus('error') } finally { lock.current = false }
  }
  let valid = false
  if (form) { try { briefSnapshot(form); valid = true } catch { /* Invalid fields remain editable. */ } }
  return <section className="project-create-form brief-editor" aria-label={ua ? 'Відомості про об’єкт' : 'Údaje o stavbě'}><header className="brief-header"><h2>{ua ? 'ВІДОМОСТІ ПРО ОБ’ЄКТ' : 'ÚDAJE O STAVBĚ'}</h2><div className="brief-header-actions">{form && <SaveButton form={briefFormId} type="submit" language={language} state={status === 'success' ? 'saved' : status === 'saving' ? 'saving' : status === 'error' || status === 'conflict' ? 'error' : 'dirty'} disabled={status === 'conflict' || !valid} />}<button type="button" className="brief-toggle" aria-expanded={briefOpen} aria-controls={briefBodyId} aria-label={briefOpen ? (ua ? 'Згорнути відомості про об’єкт' : 'Sbalit údaje o stavbě') : (ua ? 'Розгорнути відомості про об’єкт' : 'Rozbalit údaje o stavbě')} onClick={() => setBriefOpen(open => !open)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button></div></header><div id={briefBodyId} className="brief-body" hidden={!briefOpen}><label>{ua ? 'Назва об’єкта' : 'Název stavby'}<input readOnly value={project.name} /></label><label>{ua ? 'Клієнт' : 'Zákazník'}<input readOnly value={project.customer_name ?? ''} /></label>
    {status === 'loading' && <p role="status">{ua ? 'Завантаження…' : 'Načítání…'}</p>}
    {form && <form id={briefFormId} onSubmit={event => void save(event)}><div className="brief-fields">{briefFields.map(key => key === 'measurements' ? <div className="brief-measurements" key={key}>{(['area_m2', 'rooms'] as const).map(field => <label key={field}>{field === 'area_m2' ? (ua ? "Площа об'єкта (м²)" : 'Plocha objektu (m²)') : (ua ? 'Кількість кімнат' : 'Počet místností')}<input type="text" inputMode={field === 'area_m2' ? 'decimal' : 'numeric'} value={form[field]} disabled={status === 'saving'} onChange={event => { setForm({ ...form, [field]: event.target.value }); if (status !== 'conflict') setStatus('ready') }} /></label>)}<button type="button" className="details-button" disabled={status === 'saving'} onClick={() => setAreaOpen(true)}>{ua ? 'КАЛЬКУЛЯТОР ПЛОЩІ' : 'KALKULAČKA PLOCHY'}</button></div> : <label key={key}>{labels[key]}{key === 'work_description' ? <textarea rows={3} value={form[key]} disabled={status === 'saving'} onChange={event => { setForm({ ...form, [key]: event.target.value }); if (status !== 'conflict') setStatus('ready') }} /> : <input type={key.endsWith('_date') ? 'date' : 'text'} inputMode={key === 'customer_budget' ? 'decimal' : undefined} value={form[key]} disabled={status === 'saving'} onChange={event => { setForm({ ...form, [key]: event.target.value }); if (status !== 'conflict') setStatus('ready') }} />}</label>)}</div>
      {areaOpen && <RoomAreaDialog measurements={form.measurements} language={language} onCancel={() => setAreaOpen(false)} onApply={(rows, area) => { const measurements = form.measurements ? JSON.parse(form.measurements) : {}; measurements.room_area_calculator_v1 = { ...measurements.room_area_calculator_v1, rows }; measurements.area_m2 = Number(area); setForm({ ...form, measurements: JSON.stringify(measurements), area_m2: area, rooms: String(rows.length) }); if (status !== 'conflict') setStatus('ready'); setAreaOpen(false) }} />}
      </form>}</div>
    {!form && status === 'error' && <p role="alert">{ua ? 'Не вдалося завантажити дані. Оновіть сторінку.' : 'Údaje se nepodařilo načíst. Obnovte stránku.'}</p>}
      {status === 'conflict' && <p role="alert">{ua ? 'Дані змінилися в іншому місці. Ваші зміни збережено в цій формі; скопіюйте їх перед оновленням сторінки.' : 'Údaje byly mezitím změněny jinde. Vaše úpravy zůstaly ve formuláři; před obnovením stránky je zkopírujte.'}</p>}
      {form && status === 'error' && <p role="alert">{ua ? 'Не вдалося зберегти дані. Спробуйте ще раз.' : 'Údaje se nepodařilo uložit. Zkuste to znovu.'}</p>}
      {(status === 'invalid' || (status === 'ready' && !valid)) && <p role="alert">{ua ? 'Перевірте заміри, бюджет, код валюти та дати.' : 'Zkontrolujte rozměry, rozpočet, kód měny a data.'}</p>}
  </section>
}

type PortfolioFigures = { price: bigint | null; materials: bigint | null; delivery: bigint | null; labor: bigint | null; other: bigint | null; cost: bigint | null; profit: bigint | null }
function portfolioFigures(document: WorkingEstimate): PortfolioFigures {
  const price = hundredths(document.contractPrice)
  const items = document.rows.work.filter(row => (!row.kind || row.kind === 'item') && (!row.source || row.source.type === 'ITEM'))
  const ambiguous = document.rows.work.some(row => row.kind === 'unresolved' || (row.source && !['ITEM', 'SUBTOTAL', 'TOTAL', 'NOTE'].includes(row.source.type)))
  const separate = (['labor', 'materials', 'transport', 'other'] as const).some(section => document.rows[section].length > 0)
  const amounts = Object.fromEntries(linkedCostKeys.map(key => {
    const values = items.map(row => hundredths(row.costs?.[key] ?? ''))
    return [key, !separate && !ambiguous && values.length > 0 && values.every(value => value !== null) ? values.reduce<bigint>((sum, value) => sum + (value ?? 0n), 0n) : null]
  })) as Record<keyof RowCosts, bigint | null>
  const cost = linkedCostKeys.every(key => amounts[key] !== null) ? linkedCostKeys.reduce((sum, key) => sum + (amounts[key] ?? 0n), 0n) : null
  return { price, materials: amounts.materials, delivery: amounts.delivery, labor: amounts.labor, other: amounts.other, cost, profit: expectedProfit(price, cost) }
}
function ProjectHeader({ project, brief, archived, language, view, calculatorOpen, onBack, onToggle, onDelete, onPreparationTarget, onReadinessTarget, onStickySaveTarget }: { onStickySaveTarget: (node: HTMLDivElement | null) => void; onReadinessTarget: (node: HTMLDivElement | null) => void; onPreparationTarget: (node: HTMLDivElement | null) => void; brief?: ProjectBriefSummary | null; project: Project; archived: boolean; language: Language; view: WorkspaceView; calculatorOpen: boolean; onBack: () => void; onToggle: () => void; onDelete: () => void }) {
  const ua = language === 'ua'
  const copy = ua
    ? { projects: 'Об’єкти', working: "Активні об'єкти", completed: 'Завершені', archive: 'Архів', draft: 'ПІДГОТОВКА', active: 'Активний', done: 'Завершено', unknown: 'Недоступно', missing: 'Не вказано', fields: ['Клієнт', 'Адреса', 'Здача', 'Прораб'], views: { estimate: 'Кошторис', invoice: 'Фактура клієнту', overview: 'Зведення', schedule: 'Графік', risks: 'Гроші та ризики' }, delete: 'ВИДАЛИТИ STAVBU' }
    : { projects: 'Stavby', working: 'Aktivní stavby', completed: 'Dokončené', archive: 'Archiv', draft: 'PŘÍPRAVA', active: 'Aktivní', done: 'Dokončeno', unknown: 'Nedostupné', missing: 'Neuvedeno', fields: ['Klient', 'Adresa', 'Termín dokončení', 'Stavbyvedoucí'], views: { estimate: 'Rozpočet', invoice: 'Faktura zákazníkovi', overview: 'Přehled', schedule: 'Harmonogram', risks: 'Peníze a rizika' }, delete: 'SMAZAT STAVBU' }
  const status = project.state === 'DRAFT' ? copy.draft : project.state === 'ACTIVE' ? copy.active : project.state === 'COMPLETED' ? copy.done : copy.unknown
  return <><div className="workspace-sticky-bar"><strong className="workspace-sticky-title" title={project.name}>{project.name}</strong><span className="workspace-sticky-step" title={copy.views[view]}>{copy.views[view]}</span>{calculatorOpen && <div className="workspace-sticky-save" ref={onStickySaveTarget} />}</div><header className="fanda-project-header">
    <div className="fanda-project-identity">
      <nav className="fanda-breadcrumb" aria-label={ua ? 'Навігація сторінкою' : 'Drobečková navigace'}><button type="button" onClick={onBack}>{copy.projects}</button><span aria-hidden="true">/</span><span>{archived ? copy.archive : project.state === 'COMPLETED' ? copy.completed : copy.working}</span><span aria-hidden="true">/</span><span aria-current="page">{copy.views[view]}</span></nav>
      <h1>{project.name}</h1>
      <div className="fanda-project-meta">{project.state !== 'DRAFT' && <span className="fanda-project-status">{status}</span>}{[[copy.fields[0], project.customer_name], [copy.fields[1], brief?.address], [copy.fields[2], brief?.end]].filter(([, value]) => value?.trim()).map(([label, value]) => <span className="fanda-project-field" key={label}>{label}: <strong>{value}</strong></span>)}</div>
    </div>
    <div className="fanda-project-actions"><button type="button" className="details-button" aria-expanded={calculatorOpen} onClick={onToggle}>{calculatorOpen ? calculatorCopy[language].close : calculatorCopy[language].open}</button>{project.state === 'DRAFT' && <button type="button" className="delete-project-button" onClick={onDelete}>{copy.delete}</button>}</div>
    {calculatorOpen && <div className="project-preparation-slot" ref={onPreparationTarget} />}
  </header>{calculatorOpen && <div className="project-preparation-slot" ref={onReadinessTarget} />}</>
}

export function ProjectsPanel({ client, tenantId, userId, companyName, language, openForm, closeForm, route, onRoute, onDeleted, externalAction, clearExternalAction, onStepHelp, onSelectedProject, onEstimateGuard, onEstimateAnalysis }: { onEstimateAnalysis?: (request: EstimateAnalysisRequest) => void; onEstimateGuard?: (guard: EstimateLeaveGuard | null) => void; onSelectedProject?: (id: string | null) => void; onStepHelp?: (title: string, description: string, origin: HTMLButtonElement, context: { projectId: string; checkId: number; status: 'done' | 'current' | 'pending' }) => void; client: ReturnType<typeof createClient>; tenantId: string; userId: string; companyName: string; language: Language; openForm: boolean; closeForm: () => void; route: NavigationState; onRoute: (route: NavigationState) => boolean; onDeleted: (projectId: string) => void; externalAction?: { project: Project; action: 'delete' | 'archive' } | null; clearExternalAction?: () => void }) {
  const c = language === 'ua'
    ? { name: 'Назва об’єкта', customer: 'Клієнт (необов’язково)', create: 'СТВОРИТИ ОБ’ЄКТ', cancel: 'СКАСУВАТИ', loading: 'Завантаження…', empty: 'Об’єктів ще немає.', error: 'Не вдалося завантажити об’єкти. Перевірте з’єднання та спробуйте ще раз.', retry: 'ОНОВИТИ СПИСОК', uncertain: 'Не вдалося підтвердити створення. Оновіть список і перевірте, чи об’єкт уже збережено, перш ніж повторити.', success: 'Об’єкт збережено.', detail: 'ВІДКРИТИ', back: 'ДО СПИСКУ', missing: 'Не вказано', detailError: 'Не вдалося відкрити об’єкт. Спробуйте ще раз.' }
    : { name: 'Název stavby', customer: 'Zákazník (nepovinné)', create: 'VYTVOŘIT STAVBU', cancel: 'ZRUŠIT', loading: 'Načítání…', empty: 'Zatím nemáte žádné stavby.', error: 'Stavby se nepodařilo načíst. Zkontrolujte připojení a zkuste to znovu.', retry: 'OBNOVIT SEZNAM', uncertain: 'Vytvoření se nepodařilo potvrdit. Obnovte seznam a před opakováním ověřte, zda už je stavba uložená.', success: 'Stavba byla uložena.', detail: 'OTEVŘÍT', back: 'ZPĚT NA SEZNAM', missing: 'Neuvedeno', detailError: 'Stavbu se nepodařilo otevřít. Zkuste to znovu.' }
  const [projects, setProjects] = useState<Project[]>([])
  const projectColors = projectColorMap(projects.filter(project => !project.archived_at).map(project => project.id))
  const archivedColors = projectColorMap(projects.map(project => project.id))
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [name, setName] = useState('')
  const [customer, setCustomer] = useState('')
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [success, setSuccess] = useState(false)
  const [selected, setSelected] = useState<Project | null>(null)
  useEffect(() => { onSelectedProject?.(!route.invalid && selected?.id === route.projectId ? selected.id : null) }, [onSelectedProject, route.invalid, route.projectId, selected?.id])
  const [detailError, setDetailError] = useState(false)
  const [method, setMethod] = useState<CreationMethod | null>(null)
  const [calculatorOpen, setCalculatorOpen] = useState(true)
  const estimateGuard = useRef<EstimateLeaveGuard | null>(null)
  const registerEstimateGuard = useCallback((guard: EstimateLeaveGuard | null) => { estimateGuard.current = guard; onEstimateGuard?.(guard) }, [onEstimateGuard])
  function guardEstimateExit(next: () => void) { if (estimateGuard.current) return estimateGuard.current(next); next(); return true }
  const [preparationTarget, setPreparationTarget] = useState<HTMLDivElement | null>(null)
  const [readinessTarget, setReadinessTarget] = useState<HTMLDivElement | null>(null)
  const [checksTarget, setChecksTarget] = useState<HTMLElement | null>(null)
  const [stickySaveTarget, setStickySaveTarget] = useState<HTMLDivElement | null>(null)
  const [briefBudget, setBriefBudget] = useState<ProjectBriefSummary | null>(null)
  const [projectTab, setProjectTab] = useState<'working' | 'completed' | 'archive'>('working')
  const [lifecycleError, setLifecycleError] = useState<string | null>(null)
  const lifecycleBusy = useRef(false)
  const consumedExternalAction = useRef<typeof externalAction>(null)
  const workspaceView = route.workspace
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleted, setDeleted] = useState<{ id: string; name: string } | null>(null)
  const deleting = useRef(false)
  const generation = useRef(0)
  const submitting = useRef(false)
  const importing = useRef(false)
  async function refresh(current: number) {
    setStatus('loading')
    try { const result = await listProjects(client, tenantId, true); if (generation.current === current) { setProjects(result); setStatus('ready'); setUncertain(false) } }
    catch { if (generation.current === current) setStatus('error') }
  }
  useEffect(() => {
    const tracker = generation
    const current = ++tracker.current
    void refresh(current)
    return () => { tracker.current++ }
    // Client and tenant identify this mounted workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, tenantId])
  useEffect(() => {
    if (!deleted) return
    const timer = window.setTimeout(() => setDeleted(null), 4500)
    return () => window.clearTimeout(timer)
  }, [deleted])
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || uncertain || status !== 'ready' || !name.trim()) return
    submitting.current = true; setBusy(true); setSuccess(false)
    const current = generation.current
    try {
      const saved = await createProject(client, tenantId, name, customer)
      if (generation.current === current) { setProjects(previous => [saved, ...previous]); setStatus('ready'); setName(''); setCustomer(''); setMethod(null); setSuccess(true); closeForm(); if (onRoute({ section: 'projects', projectId: saved.id, workspace: 'estimate', invalid: false })) { setSelected(saved); setCalculatorOpen(true) } }
    } catch { if (generation.current === current) setUncertain(true) }
    finally { submitting.current = false; if (generation.current === current) setBusy(false) }
  }
  async function saveImport(input: XlsxImport) {
    if (importing.current) throw new Error('Import in progress')
    importing.current = true
    const current = generation.current
    try {
      const result = await importLocalXlsx(client, tenantId, userId, input)
      const projects = await listProjects(client, tenantId, true)
      const project = await readProject(client, tenantId, result.id)
      if (await verifiedUserId(client) !== userId || generation.current !== current) throw new Error('Session changed')
      setProjects(projects); setStatus('ready'); setUncertain(false); setDetailError(false); setMethod(null); closeForm(); if (onRoute({ section: 'projects', projectId: project.id, workspace: 'estimate', invalid: false })) { setSelected(project); setCalculatorOpen(true) }
    } finally { importing.current = false }
  }
  useEffect(() => {
    if (route.invalid || !route.projectId) return
    if (selected?.id === route.projectId) return
    let live = true
    setDetailError(false); setBusy(true)
    readProject(client, tenantId, route.projectId).then(result => {
      if (live) { setSelected(result); setCalculatorOpen(true); setBusy(false) }
    }).catch(() => { if (live) { setSelected(null); setDetailError(true); setBusy(false) } })
    return () => { live = false }
  }, [client, tenantId, route.projectId, route.invalid, selected?.id])
  async function runProjectDelete(target: Project, rethrow: boolean) {
    if (deleting.current || busy || target.tenant_id !== tenantId || target.state !== 'DRAFT') { if (rethrow) throw new Error('Project is not eligible for deletion'); return }
    const current = generation.current
    deleting.current = true; setBusy(true); setDeleteError(null)
    try {
      await deleteProject(client, tenantId, userId, target)
      if (generation.current === current) {
        setDeleteTarget(null); setSuccess(false)
        if (selected?.id === target.id) { setSelected(null); setCalculatorOpen(false) }
        onDeleted(target.id)
        await refresh(current)
        if (generation.current === current) setDeleted({ id: target.id, name: target.name })
      }
    } catch (error) {
      if (generation.current === current) setDeleteError(error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : (language === 'ua' ? 'Не вдалося видалити об’єкт.' : 'Stavbu se nepodařilo smazat.'))
      if (rethrow) throw error
    } finally { deleting.current = false; if (generation.current === current) setBusy(false) }
  }
  async function confirmProjectDelete() {
    if (!deleteTarget) return
    await runProjectDelete(deleteTarget, false)
  }
  async function lifecycle(project: Project, action: 'archive' | 'restore') {
    if (lifecycleBusy.current || busy) return
    const prompt = language === 'ua'
      ? { archive: 'Архівувати', restore: 'Відновити' }[action]
      : { archive: 'Archivovat', restore: 'Obnovit' }[action]
    if (!window.confirm(`${prompt} «${project.name}»?`)) return
    lifecycleBusy.current = true; setBusy(true); setLifecycleError(null)
    const current = generation.current
    try {
      await changeProjectLifecycle(client, project, action)
      if (generation.current === current) await refresh(current)
    } catch (error) {
      if (generation.current === current) setLifecycleError(error instanceof Error ? error.message : language === 'ua' ? 'Не вдалося змінити стан.' : 'Stav se nepodařilo změnit.')
    } finally { lifecycleBusy.current = false; if (generation.current === current) setBusy(false) }
  }
  useEffect(() => {
    if (!externalAction || consumedExternalAction.current === externalAction) return
    consumedExternalAction.current = externalAction
    const { project, action } = externalAction
    clearExternalAction?.()
    if (project.tenant_id !== tenantId) return
    if (action === 'delete') { setDeleteError(null); setDeleted(null); setDeleteTarget(project) }
    else void lifecycle(project, 'archive')
    // A user action is consumed once after navigation to this existing owner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalAction])
  const selectedRef = selected
  const loadSelectedBrief = useCallback(() => selectedRef ? readProjectBrief(client, selectedRef) : Promise.reject(new Error('No project')), [client, selectedRef])
  const visibleProjects = projects.filter(project => projectTab === 'archive' ? !!project.archived_at : !project.archived_at && (projectTab === 'completed' ? project.state === 'COMPLETED' : project.state !== 'COMPLETED'))
  function open(id: string) { onRoute({ section: 'projects', projectId: id, workspace: 'estimate', invalid: false }) }
  return <section className="saved-projects">
    {openForm && <div className="creation-panel"><div className="creation-header"><div><h2>{language === 'ua' ? 'Оберіть спосіб створення об’єкта.' : 'Vyberte způsob vytvoření stavby.'}</h2><p>{language === 'ua' ? 'Створіть нову STAVBA вручну, імпортуйте дані за посиланням або завантажте Excel-файл.' : 'Vytvořte novou stavbu ručně, importujte data odkazem nebo nahrajte soubor Excel.'}</p></div><button type="button" className="project-dialog-close" disabled={busy} onClick={() => { setMethod(null); closeForm() }} aria-label={language === 'ua' ? 'Закрити' : 'Zavřít'}>×</button></div><CreationChoices language={language} selected={method} onSelect={setMethod} />
    {method === 'manual' && <form className="project-create-form" onSubmit={event => void submit(event)}><h2>{language === 'ua' ? 'НОВЕ ЗАМОВЛЕННЯ' : 'NOVÁ ZAKÁZKA'}</h2><label>{c.name}<input required value={name} onChange={event => setName(event.target.value)} /></label><label>{c.customer}<input value={customer} onChange={event => setCustomer(event.target.value)} /></label><div><button className="new-project-button" type="submit" disabled={busy || uncertain || status !== 'ready' || !name.trim()}>{busy ? c.loading : language === 'ua' ? 'ЗБЕРЕГТИ ТА ПЕРЕЙТИ ДО КОШТОРИСУ' : 'ULOŽIT A PŘEJÍT K ROZPOČTU'}</button></div></form>}
    {(method === 'url' || method === 'xlsx') && <ImportPreviewPanel key={method} language={language} mode={method} userId={userId} tenantId={tenantId} onImport={saveImport} client={client} />}</div>}
    <div className="project-lifecycle-tabs" role="group" aria-label={language === 'ua' ? 'Перегляд об’єктів' : 'Přehled staveb'}>{(['working', 'completed', 'archive'] as const).map((tab, index) => <button type="button" key={tab} aria-pressed={projectTab === tab} onClick={() => setProjectTab(tab)}>{(language === 'ua' ? ["АКТИВНІ ОБ'ЄКТИ", 'ЗАВЕРШЕНІ', 'АРХІВ'] : ['AKTIVNÍ STAVBY', 'DOKONČENÉ', 'ARCHIV'])[index]}</button>)}</div>
    {!route.projectId && projects.length > 0 && projects.every(project => project.archived_at === undefined) && <p role="status">{language === 'ua' ? 'Керування життєвим циклом стане доступним після оновлення бази даних.' : 'Správa životního cyklu bude dostupná po aktualizaci databáze.'}</p>}
    {lifecycleError && <p role="alert">{lifecycleError}</p>}
    {success && <p role="status">{c.success}</p>}
    {deleted && <div className="project-toast" role="status"><span aria-hidden="true">✓</span><span>{language === 'ua' ? `STAVBA «${deleted.name}» видалена` : `STAVBA «${deleted.name}» byla smazána`}</span><button type="button" onClick={() => setDeleted(null)} aria-label={language === 'ua' ? 'Закрити повідомлення' : 'Zavřít oznámení'}>×</button></div>}
    {busy && <p role="status">{c.loading}</p>}
    {uncertain && <p role="alert">{c.uncertain}</p>}
    {status === 'loading' && <p role="status">{c.loading}</p>}
    {status === 'error' && <p role="alert">{c.error}</p>}
    {(status === 'error' || uncertain) && <button type="button" className="details-button" disabled={busy} onClick={() => void refresh(++generation.current)}>{c.retry}</button>}
    {(detailError || route.invalid) && <p role="alert">{c.detailError}</p>}
    {selected && selected.id === route.projectId && !route.invalid && workspaceView === 'estimate' ? <ObjectScreen key={`object:${selected.id}`} client={client} tenantId={tenantId} project={selected} language={language} loadBrief={loadSelectedBrief} saveBrief={patch => saveProjectBriefPatch(client, selected, patch)} saveIdentity={async (name, customer) => { const saved = await saveProjectIdentity(client, selected, name, customer); setProjects(previous => previous.map(item => item.id === selected.id ? { ...item, ...saved } : item)); return saved }} canDelete={selected.state === 'DRAFT' && selected.tenant_id === tenantId} onBack={() => onRoute({ section: 'projects', projectId: null, workspace: 'estimate', invalid: false })} onDelete={() => runProjectDelete(selected, true)} registerLeaveGuard={registerEstimateGuard} /> : selected && selected.id === route.projectId && !route.invalid ? <><ProjectHeader onStickySaveTarget={setStickySaveTarget} onReadinessTarget={setReadinessTarget} onPreparationTarget={setPreparationTarget} project={selected} brief={briefBudget?.projectId === selected.id ? briefBudget : null} archived={!!projects.find(project => project.id === selected.id)?.archived_at} language={language} view={workspaceView} calculatorOpen={calculatorOpen} onBack={() => onRoute({ section: 'projects', projectId: null, workspace: 'estimate', invalid: false })} onToggle={() => { if (calculatorOpen) guardEstimateExit(() => setCalculatorOpen(false)); else setCalculatorOpen(true) }} onDelete={() => guardEstimateExit(() => { setDeleteError(null); setDeleted(null); setDeleteTarget(selected) })} />{calculatorOpen && <div className="project-workspace-layout"><div className="project-workspace-main"><OrderDetails key={`brief:${selected.id}`} project={selected} language={language} client={client} onBudget={setBriefBudget} /><Calculator onEstimateAnalysis={onEstimateAnalysis} stickySaveTarget={stickySaveTarget} registerLeaveGuard={registerEstimateGuard} readinessTarget={readinessTarget} checksTarget={checksTarget} preparationTarget={preparationTarget} onWorkspaceView={view => onRoute({ section: 'projects', projectId: selected.id, workspace: view, invalid: false })} onStepHelp={onStepHelp} key={`estimate:${selected.id}`} language={language} client={client} tenantId={tenantId} projectId={selected.id} projectName={selected.name} customerBudget={briefBudget?.projectId === selected.id ? briefBudget : null} customerName={selected.customer_name} companyName={companyName} workspaceView={workspaceView} />{workspaceView !== 'estimate' && workspaceView !== 'invoice' && workspaceView !== 'overview' && <section className="workspace-unavailable" role="status"><h2>{(language === 'ua' ? { invoice: 'Фактура клієнту', overview: 'Зведення', schedule: 'Графік', risks: 'Гроші та ризики' } : { invoice: 'Faktura zákazníkovi', overview: 'Přehled', schedule: 'Harmonogram', risks: 'Peníze a rizika' })[workspaceView]}</h2><p>{language === 'ua' ? 'Цей розділ поки недоступний.' : 'Tato sekce zatím není dostupná.'}</p></section>}</div><aside className="project-workspace-checks project-preparation-slot" aria-label={language === 'ua' ? 'Перевірки' : 'Kontroly'} ref={setChecksTarget} /></div>}</> : status === 'ready' && (visibleProjects.length === 0 ? <p className="projects-no-results">{c.empty}</p> : <div className="saved-project-list">{visibleProjects.map(project => <ProjectCard key={project.id} project={project} language={language} client={client} tenantId={tenantId} color={projectColors.get(project.id) ?? archivedColors.get(project.id)} busy={busy} onOpen={open} onDelete={project => { setDeleteError(null); setDeleted(null); setDeleteTarget(project) }} onArchive={project => void lifecycle(project, 'archive')}><div className="project-lifecycle-actions">{project.archived_at === undefined ? null : project.archived_at ? <button type="button" disabled={busy || project.archive_revision === undefined} onClick={() => void lifecycle(project, 'restore')}>{language === 'ua' ? 'ВІДНОВИТИ' : 'OBNOVIT'}</button> : null}</div></ProjectCard>)}</div>)}
    {deleteTarget && <DeleteProjectDialog project={deleteTarget} language={language} busy={busy} error={deleteError} eligible={deleteTarget.tenant_id === tenantId && deleteTarget.state === 'DRAFT'} onCancel={() => setDeleteTarget(null)} onConfirm={() => void confirmProjectDelete()} />}
  </section>
}
