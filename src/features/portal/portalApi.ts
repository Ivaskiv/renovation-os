/* Calls the public portal edge function (no user account; the publishable key only opens the gateway). */
export type Call = (body: Record<string, unknown>) => Promise<Record<string, unknown>>
const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env

export const portalCall: Call = async body => {
  const res = await fetch((env.VITE_SUPABASE_URL ?? '') + '/functions/v1/portal', {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '' }, body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({ status: 'error' }))
  return data && typeof data === 'object' ? data as Record<string, unknown> : { status: 'error' }
}
