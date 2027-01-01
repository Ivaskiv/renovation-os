/* VOICE-01 in the owner bot: "Додай працівника …" by voice or text → questions for what is missing → card → Save.
   Nothing is written until the owner presses "Зберегти"; the database validates the draft again (telegram_add_member). */
import type { Ai } from '../_shared/ai.ts'
import { askEndShift, handleNext, nextKeyboard, parseEndShift, type NextDeps } from './workerNext.ts'
import { handleClientCallback, handleClientText, parseClientMsg, type ClientDeps } from './clientMsg.ts'
import { answer, CANCEL, merge, nextField, QUESTION, SKIP_HINT, skip, summary, type Field, type WorkerDraft } from '../_shared/workerDraft.ts'

export type Owner = { tenant_id: string; user_id: string; company: string }
export type Draft = { fields: WorkerDraft; asking: string | null }
export type VoiceDeps = {
  owner: (chatId: number) => Promise<Owner | null>
  getDraft: (chatId: number) => Promise<Draft | null>
  saveDraft: (chatId: number, owner: Owner, fields: WorkerDraft, asking: string | null) => Promise<void>
  clearDraft: (chatId: number) => Promise<void>
  addMember: (chatId: number) => Promise<{ status: string; id?: string; name?: string; reason?: string }>
  audio: (fileId: string) => Promise<Blob>
  ai: Ai
  next?: NextDeps
  app?: string | null
  client?: ClientDeps
}
export type Reply = { text: string; extra?: Record<string, unknown> }
export type Input = { text?: string; voice?: { fileId: string; duration: number } }

export const MAX_VOICE_SECONDS = 120
export const CONFIRM_KEYBOARD = { inline_keyboard: [[{ text: '✅ Зберегти', callback_data: 'w:save' }, { text: '✏️ Виправити', callback_data: 'w:edit' }], [{ text: '✖️ Скасувати', callback_data: 'w:cancel' }]] }
export const VOICE_HINT = 'Можна голосом: «Додай працівника Ігор Петренко, плиточник, 250 крон на годину, телефон 777 123 456, DPP» або «Замовнику: завтра о 8:00 приїде електрик».'
/* Text answers work too, in case the card buttons are not available. */
const SAVE = /^(зберегти|збережи|зберігай|так|ок|ok|готово)[.!]?$/i
const FIELDS = new Set<string>(['name', 'trade', 'rate_kc', 'speed', 'phone', 'engagement', 'under_18'])

async function ask(deps: VoiceDeps, chatId: number, owner: Owner, d: WorkerDraft, prefix: string[]): Promise<Reply[]> {
  const f = nextField(d)
  await deps.saveDraft(chatId, owner, d, f)
  if (f) return [{ text: [...prefix, QUESTION[f], f === 'name' ? '' : SKIP_HINT].filter(Boolean).join('\n') }]
  return [{ text: [...prefix, summary(d), '', 'Натисніть «Зберегти» або напишіть «зберегти». Щоб змінити — скажіть, що виправити.'].join('\n'), extra: { reply_markup: CONFIRM_KEYBOARD } }]
}

/* null = this chat is not an owner chat (the caller shows its usual help). */
export async function handleOwnerInput(deps: VoiceDeps, chatId: number, input: Input): Promise<Reply[] | null> {
  const owner = await deps.owner(chatId)
  if (!owner) return null
  let text = input.text?.trim() ?? '', heard: string[] = []
  if (input.voice) {
    if (input.voice.duration > MAX_VOICE_SECONDS) return [{ text: 'Голосове задовге. Надиктуйте коротше, до 2 хвилин.' }]
    try { text = await deps.ai.transcribe(await deps.audio(input.voice.fileId), 'voice.ogg') } catch { return [{ text: 'Не вдалося розпізнати голос. Спробуйте ще раз або напишіть текстом.' }] }
    if (!text) return [{ text: 'Не почула слів. Спробуйте ще раз, ближче до мікрофона.' }]
    heard = [`Почула: «${text}»`]
  }
  if (!text) return null
  /* MSG-01: «Замовнику: …» → translated, checked, sent only after «Надіслати» */
  const toClient = deps.client ? parseClientMsg(text) : null
  if (toClient && deps.client) return [...heard.map(h => ({ text: h })), ...await handleClientText(deps.client, chatId, toClient)]
  /* SHIFT-02: «Заверши зміну Роману о 13:00» */
  const endCmd = deps.next ? parseEndShift(text) : null
  if (endCmd && deps.next) return [...heard.map(h => ({ text: h })), ...await askEndShift(deps.next, chatId, endCmd)]
  const draft = await deps.getDraft(chatId)
  if (CANCEL.test(text)) { if (draft) await deps.clearDraft(chatId); return [{ text: draft ? 'Скасовано. Нічого не збережено.' : 'Немає що скасовувати.' }] }

  if (draft && !draft.asking && SAVE.test(text)) return handleCallback(deps, chatId, 'w:save')
  if (draft && draft.asking && FIELDS.has(draft.asking)) {
    const field = draft.asking as Field, quick = answer(field, text)
    if (quick && 'skip' in quick) return ask(deps, chatId, owner, skip(draft.fields, field), heard)
    if (quick) return ask(deps, chatId, owner, merge(draft.fields, quick.value), heard)
  }
  let parsed
  try { parsed = await deps.ai.extract(text, draft?.fields) } catch { return [{ text: [...heard, 'Помічник зараз недоступний. Спробуйте за хвилину.'].join('\n') }] }
  if (!draft) {
    if (parsed.intent === 'add_worker') return ask(deps, chatId, owner, merge({}, parsed.draft), heard)
    return heard.length ? [{ text: [...heard, 'Поки що голосом я вмію додавати працівника.', VOICE_HINT].join('\n') }] : null
  }
  if (!Object.keys(parsed.draft).length && draft.asking && FIELDS.has(draft.asking)) return [{ text: [...heard, 'Не зрозуміла відповідь.', QUESTION[draft.asking as Field], SKIP_HINT].join('\n') }]
  return ask(deps, chatId, owner, merge(draft.fields, parsed.draft), heard)
}

export async function handleCallback(deps: VoiceDeps, chatId: number, data: string): Promise<Reply[]> {
  /* BOT-WORKER-NEXT: buttons after «✅ Додано» (schedule, invite) do not need the draft. */
  if (deps.next && /^w:[poaie]:/.test(data)) { const r = await handleNext(deps.next, chatId, data); if (r) return r }
  if (deps.client && /^k:/.test(data)) return handleClientCallback(deps.client, chatId, data)
  const owner = await deps.owner(chatId)
  if (!owner) return [{ text: 'Цей чат не підключено як чат власника.' }]
  const draft = await deps.getDraft(chatId)
  if (!draft) return [{ text: 'Ця картка вже неактуальна. Почніть знову: «Додай працівника …».' }]
  if (data === 'w:cancel') { await deps.clearDraft(chatId); return [{ text: 'Скасовано. Нічого не збережено.' }] }
  if (data === 'w:edit') { await deps.saveDraft(chatId, owner, draft.fields, 'edit'); return [{ text: 'Що виправити? Скажіть або напишіть, наприклад: «ставка 280» або «телефон 777 000 111».' }] }
  if (data === 'w:save') {
    if (nextField(draft.fields)) return ask(deps, chatId, owner, draft.fields, [])
    const r = await deps.addMember(chatId)
    if (r.status === 'ok') return [{ text: `✅ Додано: ${r.name}. Він уже є в застосунку («Бригада»).\nЩо далі: поставити в графік і надіслати запрошення в бота.`,
      ...(r.id && deps.next ? { extra: { reply_markup: nextKeyboard(r.id, deps.app ?? null) } } : {}) }]
    if (r.status === 'invalid') return [{ text: 'Не вдалося зберегти: перевірте дані (ім’я до 80 знаків, ставка до 10 000 Kč). Натисніть «Виправити».', extra: { reply_markup: CONFIRM_KEYBOARD } }]
    return [{ text: 'Картка застаріла (минуло 30 хвилин). Почніть знову.' }]
  }
  return [{ text: 'Невідома дія.' }]
}
