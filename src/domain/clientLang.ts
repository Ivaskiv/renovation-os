/* LANG-01: the customer's language, guessed from the phone when the owner has not chosen it. */
export type ClientLang = 'ua' | 'cz'
export function langFromPhone(phone: string): ClientLang | null {
  const p = phone.replace(/[^\d+]/g, '')
  if (/^(\+|00)380/.test(p)) return 'ua'
  if (/^(\+|00)42[01]/.test(p)) return 'cz'
  return null
}
