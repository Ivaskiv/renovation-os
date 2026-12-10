import { validWorkingEstimate, normalizeWorkingEstimate, rowTotal, sectionSum, hundredths, projectForecast, expectedProfit, margin } from '../../../src/features/estimates/utils/estimate.ts'
import type { WorkingEstimate } from '../../../src/features/estimates/types/index.ts'

type Locale = 'ua' | 'cz'
type Finding = { message: string; rowIds: string[] }
export type Analysis = { conclusion: string; incomplete: Finding[]; duplicates: Finding[]; financialRisks: Finding[]; recommendations: Finding[] }
type ContextRow = { id: string; sectionId: string; workId: string | null; hasDescription: boolean; quantityHundredths: string | null; hasUnit: boolean; unit: string | null; rateHalere: string | null; materialCostHalere: string | null; totalHalere: string | null }
type Context = { locale: Locale; revision: number; rows: ContextRow[]; financials: { workTotalHalere: string | null; contractPriceHalere: string | null; forecastCostHalere: string | null; profitHalere: string | null; margin: string | null } }
type Deps = { authenticate: (token: string) => Promise<string | null>; read: (token: string, projectId: string) => Promise<{ document: unknown; revision: number } | null>; generate: (context: Context, signal: AbortSignal) => Promise<unknown>; limit: (token: string) => Promise<{ allowed: boolean; retryAfter: number }>; timeoutMs?: number }
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }
const send = (status: number, error: string, extra: Record<string, string> = {}) => new Response(JSON.stringify({ error }), { status, headers: { ...cors, ...extra } })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const cents = (n: bigint | null) => n === null ? null : n.toString()
// The provider receives only derived numeric fields, allowlisted units and opaque per-request labels.
// Description and section identity are used locally for equality only and are never transmitted.
const identity = (value: string) => value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase()
const units = new Map<string,string>([['ks','ks'],['шт.','ks'],['шт','ks'],['pcs','ks'],['m²','m2'],['m2','m2'],['м²','m2'],['м2','m2'],['m','m'],['м','m'],['hod.','hour'],['год.','hour'],['h','hour'],['кг','kg'],['kg','kg'],['л','l'],['l','l']])
export function makeContext(doc: WorkingEstimate, revision: number, locale: Locale): Context {
 const normalized = normalizeWorkingEstimate(doc)
 if (normalized.rows.work.length > 500) throw new Error('too_large')
 let section = ''; const rows: ContextRow[] = []; const sections = new Map<string,string>(); const works = new Map<string,string>()
 const alias = (map: Map<string,string>, value: string, prefix: string) => { if (!map.has(value)) map.set(value, `${prefix}${map.size + 1}`); return map.get(value)! }
 for (const row of normalized.rows.work) {
  if (row.kind === 'section') { section = row.description; continue }
  if (row.kind !== 'item' || (row.source && row.source.type !== 'ITEM')) continue
  const description = identity(row.description), category = identity(row.category || row.source?.category || section)
  const material = hundredths(row.costs?.materials ?? '')
  rows.push({ id: `r${rows.length + 1}`, sectionId: alias(sections, category, 's'), workId: description ? alias(works, description, 'w') : null, hasDescription: !!description, quantityHundredths: cents(hundredths(row.quantity)), hasUnit: !!row.unit.trim(), unit: row.unit.trim() ? (units.get(identity(row.unit)) ?? 'other') : null, rateHalere: cents(hundredths(row.rate)), materialCostHalere: cents(material), totalHalere: cents(rowTotal(row, 'work')) })
 }
 const work = sectionSum(normalized.rows.work, 'work'), price = hundredths(normalized.contractPrice)
 const raw = normalized.costForecast
 const extra: Record<string,string> = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).filter((entry): entry is [string,string] => typeof entry[1] === 'string')) : {}
 const forecast = projectForecast(normalized.rows, extra, normalized.materialsReview, normalized.costReviews), profit = expectedProfit(price, forecast)
 return { locale, revision, rows, financials: { workTotalHalere:cents(work), contractPriceHalere:cents(price), forecastCostHalere:cents(forecast), profitHalere:cents(profit), margin: profit !== null && price !== null && price > 0n ? margin(profit, price) : null } }
}
// The model selects only verifiable fact types; messages and duplicates are owned by the server.
export function groundAnalysis(context: Context, value: unknown): Analysis {
 if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 1 || !('checks' in value) || !Array.isArray(value.checks) || value.checks.length > 500) throw new Error('invalid_provider_response')
 const ua = context.locale === 'ua', seen = new Set<string>(), incomplete: Finding[] = [], financialRisks: Finding[] = []
 const labels: Record<string, [string,string]> = {
  description_missing: ['Назва роботи не заповнена.', 'Název práce není vyplněn.'],
  quantity_missing: ['Кількість не вказана або має некоректний формат.', 'Množství není uvedeno nebo má neplatný formát.'],
  price_missing: ['Ціна не вказана або має некоректний формат.', 'Cena není uvedena nebo má neplatný formát.'],
  unit_missing: ['Одиницю виміру не вказано.', 'Měrná jednotka není uvedena.'],
  finance_unknown: ['Недостатньо даних для прогнозу прибутку та маржі.', 'Pro odhad zisku a marže nejsou dostatečné údaje.'],
 }
 for (const item of value.checks) {
  if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).length !== 2 || typeof item.kind !== 'string' || typeof item.rowId !== 'string' || !Object.hasOwn(labels, item.kind)) throw new Error('invalid_provider_response')
  const key = `${item.kind}:${item.rowId}`
  if (seen.has(key)) throw new Error('invalid_provider_response')
  seen.add(key)
  if (item.kind === 'finance_unknown') {
   if (item.rowId !== '' || context.financials.profitHalere !== null) throw new Error('invalid_provider_response')
   financialRisks.push({ message: labels[item.kind][ua ? 0 : 1], rowIds: [] }); continue
  }
  const row = context.rows.find(r => r.id === item.rowId)
  if (!row || !(item.kind === 'description_missing' ? !row.hasDescription : item.kind === 'quantity_missing' ? row.quantityHundredths === null : item.kind === 'price_missing' ? row.rateHalere === null : item.kind === 'unit_missing' ? !row.hasUnit : false)) throw new Error('invalid_provider_response')
  incomplete.push({ message: labels[item.kind][ua ? 0 : 1], rowIds: [row.id] })
 }
 // Complete the factual checks even if the model omitted a confirmed missing value.
 for (const row of context.rows) {
  const missing: [string,boolean][] = [['description_missing', !row.hasDescription], ['quantity_missing', row.quantityHundredths === null], ['price_missing', row.rateHalere === null], ['unit_missing', !row.hasUnit]]
  for (const [kind, absent] of missing) if (absent && !seen.has(`${kind}:${row.id}`)) incomplete.push({ message: labels[kind][ua ? 0 : 1], rowIds: [row.id] })
 }
 if (context.financials.profitHalere === null && !seen.has('finance_unknown:')) financialRisks.push({ message: labels.finance_unknown[ua ? 0 : 1], rowIds: [] })
 const groups = new Map<string,string[]>()
 for (const row of context.rows) if (row.workId) groups.set(row.workId, [...(groups.get(row.workId) ?? []), row.id])
 const duplicates: Finding[] = []
 for (const ids of groups.values()) if (ids.length > 1) for (let i=0; i<ids.length; i+=20) duplicates.push({ message: ua ? 'Назви цих робіт збігаються; перевірте, чи немає повторення.' : 'Názvy těchto prací se shodují; zkontrolujte možné opakování.', rowIds: ids.slice(i > 0 && ids.length - i === 1 ? i - 1 : i,i+20) })
 return { conclusion: ua ? 'Аналіз ґрунтується на наявних даних збереженого кошторису.' : 'Analýza vychází z dostupných údajů uloženého rozpočtu.', incomplete, duplicates, financialRisks, recommendations: [] }
}
function validateResult(value: unknown, ids: Set<string>): value is Analysis {
 if (!value || typeof value !== 'object' || Array.isArray(value)) return false
 const o = value as Record<string, unknown>, keys=['conclusion','incomplete','duplicates','financialRisks','recommendations']
 if (Object.keys(o).length !== keys.length || keys.some(k => !(k in o)) || typeof o.conclusion !== 'string' || !o.conclusion.trim() || o.conclusion.length > 3000) return false
 return keys.slice(1).every(k => Array.isArray(o[k]) && o[k].length <= 100 && o[k].every((v: unknown) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const x = v as Record<string, unknown>
  return Object.keys(x).length === 2 && typeof x.message === 'string' && !!x.message.trim() && x.message.length <= 1000 && Array.isArray(x.rowIds) && x.rowIds.length <= 20 && x.rowIds.every(id => typeof id === 'string' && ids.has(id))
 }))
}
// Reject the entire answer rather than removing words and possibly changing its meaning.
const technicalCopy = /(?<![\p{L}\p{N}_])(?:[rsw]\d+|contractPrice(?:Halere)?|workTotalHalere|forecastCost(?:Halere)?|profit(?:Halere)?|margin|financials|sectionId|workId|rowIds|hasDescription|hasUnit|unit|quantity(?:Hundredths)?|rate(?:Halere)?|materialCost(?:Halere)?|totalHalere|null|true|false)(?![\p{L}\p{N}_])/iu
function hasTechnicalCopy(value: Analysis): boolean {
 return technicalCopy.test(value.conclusion) || (['incomplete','duplicates','financialRisks','recommendations'] as const).some(key => value[key].some(item => technicalCopy.test(item.message)))
}
export function createHandler(deps: Deps) {
 return async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return send(405, 'method_not_allowed')
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')
  if (!match) return send(401, 'unauthorized')
  const user = await deps.authenticate(match[1]).catch(() => null)
  if (!user) return send(401, 'unauthorized')
  let limit: { allowed: boolean; retryAfter: number }
  try { limit = await deps.limit(match[1]); if (typeof limit.allowed !== 'boolean' || !Number.isInteger(limit.retryAfter) || limit.retryAfter < 0 || limit.retryAfter > 60 || (!limit.allowed && limit.retryAfter === 0)) throw new Error('invalid_limit') } catch { return send(503, 'rate_limiter_unavailable') }
  if (!limit.allowed) return send(429, 'rate_limited', { 'Retry-After': String(limit.retryAfter) })
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return send(415, 'invalid_content_type')
  if (Number(req.headers.get('content-length') ?? 0) > 1024) return send(413, 'request_too_large')
  let input: unknown
  try { const reader = req.body?.getReader(); const parts: Uint8Array[] = []; let size = 0; if (reader) { while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 1024) { await reader.cancel(); return send(413, 'request_too_large') }; parts.push(part.value) } }; const bytes = new Uint8Array(size); let offset = 0; for (const part of parts) { bytes.set(part, offset); offset += part.length }; input = JSON.parse(new TextDecoder().decode(bytes)) } catch { return send(400, 'invalid_request') }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return send(400, 'invalid_request')
  const o = input as Record<string,unknown>
  if (Object.keys(o).length !== 2 || typeof o.projectId !== 'string' || !uuid.test(o.projectId) || (o.locale !== 'ua' && o.locale !== 'cz')) return send(400, 'invalid_request')
  let result: Awaited<ReturnType<Deps['read']>>
  try { result = await deps.read(match[1], o.projectId) } catch { return send(503, 'data_unavailable') }
  if (!result) return send(404, 'estimate_not_found')
  if (!Number.isSafeInteger(result.revision) || result.revision < 1 || !validWorkingEstimate(result.document)) return send(422, 'invalid_estimate')
  let context: Context
  try { context = makeContext(result.document, result.revision, o.locale) } catch { return send(422, 'unsupported_estimate_content') }
  if (!context.rows.length) return send(422, 'empty_estimate')
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 20000)
  try {
   const ids = new Set(context.rows.map(r => r.id))
   let output = await deps.generate(context, controller.signal)
   if (!validateResult(output, ids)) return send(502, 'invalid_provider_response')
   if (hasTechnicalCopy(output)) {
    output = await deps.generate(context, controller.signal)
    if (!validateResult(output, ids) || hasTechnicalCopy(output)) return send(502, 'invalid_provider_response')
   }
   const sourceRows = normalizeWorkingEstimate(result.document).rows.work.filter(row => row.kind === 'item' && (!row.source || row.source.type === 'ITEM'))
   const mapping = new Map(context.rows.map((row, index) => [row.id, sourceRows[index].stableId!]))
   const resolved = { ...output, ...Object.fromEntries(['incomplete','duplicates','financialRisks','recommendations'].map(key => [key, output[key as keyof Analysis] instanceof Array ? (output[key as keyof Analysis] as Finding[]).map(f => ({ ...f, rowIds: f.rowIds.map(id => mapping.get(id)!) })) : []])) }
   return new Response(JSON.stringify({ revision: result.revision, analysis: resolved }), { headers: cors })
  } catch { return send(controller.signal.aborted ? 504 : 502, controller.signal.aborted ? 'provider_timeout' : 'provider_unavailable') } finally { clearTimeout(timer) }
 }
}
