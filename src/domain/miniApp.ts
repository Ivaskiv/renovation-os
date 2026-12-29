/* Telegram Mini App: is the page opened inside Telegram, and what does the auth function answer mean. */
export const launchedInTelegram = (hash: string, search = '') => /tgWebAppData=/.test(hash) || /tgWebAppData=/.test(search)
export type MiniAuth = { kind: 'owner'; token_hash: string } | { kind: 'worker'; session: string } | { kind: 'pending' | 'rejected'; company: string } | { kind: 'none'; status?: string }
export function readMiniAuth(raw: unknown): MiniAuth {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  if (o.kind === 'owner' && typeof o.token_hash === 'string' && /^[0-9a-f]{20,128}$/i.test(o.token_hash)) return { kind: 'owner', token_hash: o.token_hash }
  if (o.kind === 'worker' && typeof o.session === 'string' && /^[0-9a-f]{64}$/.test(o.session)) return { kind: 'worker', session: o.session }
  if ((o.kind === 'pending' || o.kind === 'rejected') && typeof o.company === 'string') return { kind: o.kind, company: o.company.slice(0, 160) }
  return typeof o.status === 'string' && /^[a-z_]{1,20}$/.test(o.status) ? { kind: 'none', status: o.status } : { kind: 'none' }
}

/* TG-SIGNUP: what the gate says for each answer of «register» / «link». */
export function gateNotice(status: string | undefined, ua: boolean): string | null {
  const M: Record<string, [string, string]> = {
    bad_name: ['Назва фірми — від 2 до 160 символів.', 'Název firmy — 2 až 160 znaků.'],
    busy: ['Сьогодні забагато заявок — спробуйте завтра.', 'Dnes je příliš mnoho žádostí — zkuste to zítra.'],
    member: ['Цей акаунт уже має фірму — відкрийте застосунок знову.', 'Tento účet už firmu má — otevřete aplikaci znovu.'],
    worker: ['Ви підключені як працівник.', 'Jste připojen jako pracovník.'],
    linked: ['Telegram підключено ✅', 'Telegram připojen ✅'],
    not_owner: ['Цей акаунт не є власником фірми.', 'Tento účet není majitelem firmy.'],
    taken: ['Цей Telegram уже підключено до іншої фірми.', 'Tento Telegram je už připojen k jiné firmě.'],
    unauthorized: ['Невірна пошта або пароль.', 'Nesprávný e-mail nebo heslo.'],
  }
  return status && M[status] ? M[status][ua ? 0 : 1] : null
}
