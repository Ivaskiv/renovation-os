/* FIX-EMAIL-INPUT-01: email format check used on blur and before saving.
   The input is type="text" (Chromium returns selectionStart = null for type="email"), so the format is checked here. */
export function normalizeEmail(value: string): string {
  return value.trim()
}

/* One @, a non-empty local part, a dotted domain, no spaces. Letter case is accepted as typed. */
export function isValidEmail(value: string): boolean {
  const email = normalizeEmail(value)
  if (email.length === 0 || email.length > 254) return false
  return /^[^\s@,;]+@[^\s@,;.]+(?:\.[^\s@,;.]+)+$/.test(email)
}
