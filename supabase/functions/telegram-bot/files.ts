/* FILES-02 in the bot: a photo or a receipt from the owner or a linked worker.
   Photo arrives → «Чек чи фото з об'єкта?» → «Який об'єкт?» (skipped when there is one) → stored in project-files.
   A receipt is read by AI (amount, shop, date) and waits for the owner's confirmation on the web. Nothing is stored
   before the object is chosen; the database checks the sender and the object again (telegram_save_file). */

export type Sender = { role: 'owner' | 'worker'; tenant_id: string; member_id: string | null; name: string; projects: { id: string; name: string }[] }
export type FileDraft = { file_id: string; mime: string; caption: string; kind?: 'receipt' | 'photo' }
export type Receipt = { amount_cents: number | null; vendor: string | null; date: string | null }
export type FileDeps = {
  sender: (chatId: number) => Promise<Sender | null>
  getDraft: (chatId: number) => Promise<FileDraft | null>
  saveDraft: (chatId: number, tenantId: string, d: FileDraft) => Promise<void>
  clearDraft: (chatId: number) => Promise<void>
  download: (fileId: string) => Promise<Blob>
  upload: (path: string, file: Blob, mime: string) => Promise<void>
  remove: (path: string) => Promise<void>
  save: (chatId: number, a: { project: string; kind: 'receipt' | 'photo'; path: string; caption: string; receipt: Receipt | null }) => Promise<{ status: string; project?: string }>
  readReceipt: (image: Blob, mime: string) => Promise<Receipt>
  uuid: () => string
}
export type Reply = { text: string; extra?: Record<string, unknown> }
export type Incoming = { fileId: string; mime: string; size: number; caption: string }

export const MAX_FILE_BYTES = 10 * 1024 * 1024
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }
export const KIND_KEYBOARD = { inline_keyboard: [[{ text: '🧾 Чек', callback_data: 'f:receipt' }, { text: '📷 Фото з об\'єкта', callback_data: 'f:photo' }], [{ text: '✖️ Скасувати', callback_data: 'f:cancel' }]] }
export const NO_PROJECTS = { owner: 'Немає об\'єктів у роботі. Погодьте кошторис або почніть роботи в застосунку — тоді сюди можна надсилати фото й чеки.', worker: 'Ви не призначені на жоден об\'єкт цього тижня. Попросіть власника поставити вас у графік.' }

const kc = (c: number | null) => c === null ? '' : Math.round(c / 100).toLocaleString('cs-CZ').replace(/ /g, ' ') + ' Kč'
const dm = (iso: string | null) => iso ? Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.' : ''
const RECEIPT_WORDS = /(?<!\p{L})(чек|účtenka|uctenka|paragon|faktura|receipt)(?!\p{L})/iu

export function projectKeyboard(projects: Sender['projects']) {
  return { inline_keyboard: [...projects.slice(0, 8).map((p, i) => [{ text: p.name.slice(0, 60), callback_data: 'f:p:' + i }]), [{ text: '✖️ Скасувати', callback_data: 'f:cancel' }]] }
}

/* A photo or document arrived. null = this chat is neither an owner nor a linked worker. */
export async function handleFile(deps: FileDeps, chatId: number, f: Incoming): Promise<Reply[] | null> {
  const s = await deps.sender(chatId)
  if (!s) return null
  if (!(f.mime in EXT)) return [{ text: 'Надішліть фото (JPG, PNG) або PDF.' }]
  if (f.size > MAX_FILE_BYTES) return [{ text: 'Файл більший за 10 МБ. Надішліть фото звичайним способом (не «як файл»).' }]
  if (!s.projects.length) return [{ text: NO_PROJECTS[s.role] }]
  const draft: FileDraft = { file_id: f.fileId, mime: f.mime, caption: f.caption.slice(0, 300) }
  if (RECEIPT_WORDS.test(f.caption)) return choose(deps, chatId, s, { ...draft, kind: 'receipt' })
  await deps.saveDraft(chatId, s.tenant_id, draft)
  return [{ text: 'Що це?', extra: { reply_markup: KIND_KEYBOARD } }]
}

async function choose(deps: FileDeps, chatId: number, s: Sender, d: FileDraft): Promise<Reply[]> {
  if (s.projects.length === 1) return store(deps, chatId, s, d, s.projects[0].id)
  await deps.saveDraft(chatId, s.tenant_id, d)
  return [{ text: d.kind === 'receipt' ? 'Чек до якого об\'єкта?' : 'Фото з якого об\'єкта?', extra: { reply_markup: projectKeyboard(s.projects) } }]
}

async function store(deps: FileDeps, chatId: number, s: Sender, d: FileDraft, projectId: string): Promise<Reply[]> {
  const kind = d.kind ?? 'photo'
  let blob: Blob
  try { blob = await deps.download(d.file_id) } catch { await deps.clearDraft(chatId); return [{ text: 'Не вдалося отримати файл від Telegram. Надішліть ще раз.' }] }
  if (blob.size > MAX_FILE_BYTES) { await deps.clearDraft(chatId); return [{ text: 'Файл більший за 10 МБ.' }] }
  const path = `${s.tenant_id}/${projectId}/${kind}-${deps.uuid()}.${EXT[d.mime] ?? 'jpg'}`
  let receipt: Receipt | null = null
  if (kind === 'receipt' && d.mime !== 'application/pdf') receipt = await deps.readReceipt(blob, d.mime).catch(() => null)
  try { await deps.upload(path, blob, d.mime) } catch { return [{ text: 'Не вдалося зберегти файл. Спробуйте ще раз.' }] }
  const r = await deps.save(chatId, { project: projectId, kind, path, caption: d.caption, receipt })
  await deps.clearDraft(chatId)
  if (r.status !== 'ok') { await deps.remove(path).catch(() => {}); return [{ text: 'Цей об\'єкт вам зараз недоступний. Надішліть файл ще раз.' }] }
  if (kind === 'photo') return [{ text: `📷 Фото збережено: «${r.project}».` }]
  const read = receipt && receipt.amount_cents !== null ? `${kc(receipt.amount_cents)}${receipt.vendor ? ' · ' + receipt.vendor : ''}${receipt.date ? ' · ' + dm(receipt.date) : ''}` : 'суму не вдалося прочитати'
  return [{ text: `🧾 Чек збережено: «${r.project}» — ${read.replace(/\.$/, '')}.\n${s.role === 'owner' ? 'Підтвердіть його в застосунку: «Звітність» → «Чеки».' : 'Власник перевірить і підтвердить.'}` }]
}

export async function handleFileCallback(deps: FileDeps, chatId: number, data: string): Promise<Reply[]> {
  const s = await deps.sender(chatId)
  if (!s) return [{ text: 'Цей чат не підключено.' }]
  const d = await deps.getDraft(chatId)
  if (!d) return [{ text: 'Ця картка вже неактуальна. Надішліть фото ще раз.' }]
  if (data === 'f:cancel') { await deps.clearDraft(chatId); return [{ text: 'Скасовано. Нічого не збережено.' }] }
  if (data === 'f:receipt' || data === 'f:photo') return choose(deps, chatId, s, { ...d, kind: data === 'f:receipt' ? 'receipt' : 'photo' })
  const m = /^f:p:(\d)$/.exec(data)
  if (m && s.projects[Number(m[1])]) return store(deps, chatId, s, d, s.projects[Number(m[1])].id)
  return [{ text: 'Невідома дія.' }]
}

/* OpenAI request that reads a receipt photo into amount, shop and date (structured output). */
export function receiptRequest(model: string, dataUrl: string) {
  return {
    model,
    input: [{ role: 'user', content: [
      { type: 'input_text', text: 'Це фото чека або рахунку з будівельного магазину в Чехії. Поверни загальну суму до сплати в кронах (з ПДВ), назву магазину і дату покупки (YYYY-MM-DD). Якщо щось не видно — null.' },
      { type: 'input_image', image_url: dataUrl },
    ] }],
    text: { format: { type: 'json_schema', name: 'receipt', strict: true, schema: { type: 'object', additionalProperties: false, required: ['total_czk', 'vendor', 'date'],
      properties: { total_czk: { type: ['number', 'null'] }, vendor: { type: ['string', 'null'] }, date: { type: ['string', 'null'] } } } } },
  }
}
export function receiptFromModel(raw: unknown): Receipt {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const total = typeof o.total_czk === 'number' && Number.isFinite(o.total_czk) && o.total_czk >= 0 && o.total_czk < 1e9 ? Math.round(o.total_czk * 100) : null
  const vendor = typeof o.vendor === 'string' && o.vendor.trim() ? o.vendor.trim().slice(0, 160) : null
  const date = typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null
  return { amount_cents: total, vendor, date }
}
