/* Telegram Mini App: is the page opened inside Telegram, and what does the auth function answer mean. */
export const launchedInTelegram = (hash: string, search = '') => /tgWebAppData=/.test(hash) || /tgWebAppData=/.test(search)
export type MiniAuth = { kind: 'owner'; token_hash: string } | { kind: 'worker'; session: string } | { kind: 'none' }
export function readMiniAuth(raw: unknown): MiniAuth {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  if (o.kind === 'owner' && typeof o.token_hash === 'string' && /^[0-9a-f]{20,128}$/i.test(o.token_hash)) return { kind: 'owner', token_hash: o.token_hash }
  if (o.kind === 'worker' && typeof o.session === 'string' && /^[0-9a-f]{64}$/.test(o.session)) return { kind: 'worker', session: o.session }
  return { kind: 'none' }
}
