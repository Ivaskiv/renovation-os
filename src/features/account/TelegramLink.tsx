/* Owner links the company bot to their Telegram (TELEGRAM-01): one-time code, valid 10 minutes. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'

type Client = ReturnType<typeof createClient>
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>
const BOT = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_TELEGRAM_BOT_USERNAME ?? '').replace(/^@/, '')

export function telegramLinkUrl(bot: string, code: string): string | null {
  return /^[A-Za-z0-9_]{5,32}$/.test(bot) && /^[A-Za-z0-9]{16,64}$/.test(code) ? `https://t.me/${bot}?start=link_${code}` : null
}

export function TelegramLink({ client, tenantId }: { client: Client; tenantId: string }) {
  const [linked, setLinked] = useState<boolean | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const rpc: Rpc = useCallback((fn, args) => (client.rpc.bind(client) as unknown as (this: Client, f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>).call(client, fn, args), [client])
  const refresh = useCallback(async () => {
    const { data, error: e } = await client.from('telegram_links').select('chat_id').eq('tenant_id', tenantId).limit(1)
    if (e) throw e
    setLinked((data ?? []).length > 0)
  }, [client, tenantId])
  useEffect(() => { refresh().catch(() => setError(true)) }, [refresh])

  async function connect() {
    setBusy(true); setError(false)
    try { const { data, error: e } = await rpc('create_telegram_link_code', { p_tenant_id: tenantId }); if (e || typeof data !== 'string') throw e; setCode(data) } catch { setError(true) } finally { setBusy(false) }
  }
  async function disconnect() {
    setBusy(true); setError(false)
    try { const { error: e } = await rpc('unlink_telegram', { p_tenant_id: tenantId }); if (e) throw e; setCode(null); await refresh() } catch { setError(true) } finally { setBusy(false) }
  }
  const url = code ? telegramLinkUrl(BOT, code) : null
  return <section className="telegram-link"><h2>Telegram-сповіщення</h2>
    <p>Погодження кошторисів, рахунки, оплати, прострочки й щоденне зведення о 7:00 — в одному чаті з ботом компанії.</p>
    {linked === null && !error && <p role="status">Перевірка…</p>}
    {linked && <p role="status">✓ Telegram підключено.</p>}
    <div className="company-profile-actions">
      <button type="button" className="new-project-button" disabled={busy} onClick={() => void connect()}>{linked ? 'Підключити інший чат' : 'Підключити Telegram'}</button>
      {linked && <button type="button" className="details-button" disabled={busy} onClick={() => void disconnect()}>Відключити</button>}
      {code && <button type="button" className="details-button" disabled={busy} onClick={() => void refresh()}>Я натиснула Start — перевірити</button>}
    </div>
    {code && (url ? <p><a href={url} target="_blank" rel="noopener noreferrer">Відкрити бота й натиснути Start ↗</a> · посилання діє 10 хвилин.</p>
      : <p>Надішліть боту компанії повідомлення: <code>/start link_{code}</code> (діє 10 хвилин).</p>)}
    {error && <p role="alert">Не вдалося виконати дію. Спробуйте ще раз.</p>}
  </section>
}
