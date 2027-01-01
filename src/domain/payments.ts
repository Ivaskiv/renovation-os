/* PAY-01: paying people safely. The app never moves money: for a bank payment it builds a QR Platba (Czech banking
   standard «SPD», read by every Czech bank app) — the owner checks it in his bank and confirms there; for cash it keeps
   the legal limit and a numbered cash document. */
export const CASH_LIMIT_CENTS = 27000000 // 270 000 Kč a day to one recipient (zákon 254/2004 Sb., § 4)

const clean = (s: string) => s.replace(/\s/g, '')
/* Czech account «[prefix-]number/bank» → IBAN CZkk BBBB PPPPPP NNNNNNNNNN (mod 97 check digits, ISO 13616) */
export function czIban(account: string): string | null {
  const a = clean(account).toUpperCase()
  if (/^CZ\d{22}$/.test(a)) return validIban(a) ? a : null
  const m = /^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/.exec(a)
  if (!m) return null
  const bban = m[3] + (m[1] ?? '').padStart(6, '0') + m[2].padStart(10, '0')
  const check = 98 - mod97(bban + '123500') // C=12, Z=35, then 00
  return 'CZ' + String(check).padStart(2, '0') + bban
}
function mod97(digits: string): number { let r = 0; for (const ch of digits) r = (r * 10 + Number(ch)) % 97; return r }
function validIban(iban: string): boolean {
  const moved = iban.slice(4) + iban.slice(0, 4)
  return mod97(moved.replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55))) === 1
}
/* SPD 1.0 payment string. Message without «*», max 60 chars; variable symbol digits only, max 10. */
export function spd(p: { iban: string; amountCents: number; message?: string; vs?: string; name?: string }): string {
  const parts = ['SPD', '1.0', 'ACC:' + p.iban, 'AM:' + (p.amountCents / 100).toFixed(2), 'CC:CZK']
  if (p.name) parts.push('RN:' + p.name.replace(/\*/g, ' ').slice(0, 35))
  if (p.message) parts.push('MSG:' + p.message.replace(/\*/g, ' ').slice(0, 60))
  if (p.vs && /^\d{1,10}$/.test(p.vs)) parts.push('X-VS:' + p.vs)
  return parts.join('*')
}
/* Only digits of the invoice number, ≤ 10 — that is how Czech banks pair a payment with an invoice */
export const vsFrom = (number: string | null | undefined) => (String(number ?? '').replace(/\D/g, '').slice(-10) || undefined)
export function cashCheck(alreadyTodayCents: number, amountCents: number): 'ok' | 'over_limit' {
  return alreadyTodayCents + amountCents > CASH_LIMIT_CENTS ? 'over_limit' : 'ok'
}
/* which way is safer for the owner — said next to the buttons */
export const METHOD_NOTE: Record<'bank' | 'cash', [string, string]> = {
  bank: ['Банк: слід у виписці, QR без помилок у номері рахунку. Для OSVČ-фактур — найкраще.', 'Banka: stopa ve výpisu, QR bez chyb v čísle účtu. Pro faktury OSVČ nejlepší.'],
  cash: ['Готівка: видатковий касовий документ з номером, працівник підтверджує «отримав» у боті. Не більше 270 000 Kč на людину за день.', 'Hotovost: výdajový pokladní doklad s číslem, pracovník potvrdí převzetí v botu. Max 270 000 Kč na osobu a den.'],
}
