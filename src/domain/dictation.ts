/* VOICE-EVERYWHERE: which fields get the 🎤 button and how dictated words join what is already typed. */
export type FieldLike = { tagName: string; type?: string; readOnly?: boolean; disabled?: boolean; dataset?: Record<string, string | undefined>; autocomplete?: string }

/* Free text only: names, notes, descriptions, addresses, search, chat. Not passwords, e-mails, numbers or dates. */
export function dictatable(el: FieldLike | null): boolean {
  if (!el || el.readOnly || el.disabled || el.dataset?.noVoice !== undefined) return false
  if (el.tagName === 'TEXTAREA') return true
  return el.tagName === 'INPUT' && ['text', 'search', ''].includes((el.type ?? 'text').toLowerCase()) && el.autocomplete !== 'one-time-code'
}

/* Put the words at the cursor with sensible spaces; keep within maxLength. Returns the new value and cursor. */
export function insertWords(value: string, start: number, end: number, words: string, maxLength = -1): { value: string; cursor: number } {
  const w = words.trim().replace(/\s+/g, ' ')
  if (!w) return { value, cursor: end }
  const before = value.slice(0, start), after = value.slice(end)
  const lead = before && !/\s$/.test(before) ? ' ' : '', tail = after && !/^[\s.,;:!?)]/.test(after) ? ' ' : ''
  let piece = lead + (before.trim() ? w : w.charAt(0).toUpperCase() + w.slice(1)) + tail
  if (maxLength >= 0) piece = piece.slice(0, Math.max(0, maxLength - before.length - after.length))
  return { value: before + piece + after, cursor: before.length + piece.length }
}

export const DICTATION_MAX_MS = 60000
