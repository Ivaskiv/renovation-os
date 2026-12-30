/* SAY-01: «Скажи Рулетці» — «Додай об’єкт Квартира Прага 9, клієнт Новák» or «Додай Петра, плиточник, 250 крон».
   Commands start with an action word; the server turns the words into fields; the owner checks a card and confirms. */
const VERB = /^\s*(додай|додати|створи|створити|запиши|přidej|přidat|vytvoř|vytvořit|zapiš)(?!\p{L})/iu
export const isCommand = (text: string) => VERB.test(text)

export type Command =
  | { kind: 'project'; name: string; customer: string; address: string }
  | { kind: 'worker'; name: string; trade: string; rate: string; phone: string }

const str = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : ''

/* What the server answered → a card to check, or null when it is not one of the two actions. */
export function readCommand(raw: unknown): Command | null {
  const o = raw as { intent?: unknown; project?: Record<string, unknown>; worker?: Record<string, unknown> } | null
  if (!o || typeof o !== 'object') return null
  if (o.intent === 'add_project' && o.project && str(o.project.name, 160))
    return { kind: 'project', name: str(o.project.name, 160), customer: str(o.project.customer, 200), address: str(o.project.address, 300) }
  if (o.intent === 'add_worker' && o.worker && str(o.worker.name, 120)) {
    const r = o.worker.rate_czk
    return { kind: 'worker', name: str(o.worker.name, 120), trade: str(o.worker.trade, 80), rate: typeof r === 'number' && r > 0 && r <= 10000 ? String(Math.round(r * 100) / 100) : '', phone: str(o.worker.phone, 40) }
  }
  return null
}

/* Fields for crew_add_member (same rules as the crew screen): rate 0 < x ≤ 10 000 Kč/h or not set. */
export function workerFields(c: Extract<Command, { kind: 'worker' }>): Record<string, unknown> | null {
  if (!c.name.trim()) return null
  const raw = c.rate.replace(/\s|\u00a0/g, '').replace(',', '.'), rate = raw ? Number(raw) : null
  if (rate !== null && (!Number.isFinite(rate) || rate <= 0 || rate > 10000)) return null
  return { name: c.name.trim(), trade: c.trade.trim() || null, phone: c.phone.trim() || null, hourly_rate_cents: rate === null ? null : Math.round(rate * 100), speed: 1 }
}
