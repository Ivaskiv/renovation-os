/* Contact actions for one crew member (P6a): Telegram invite (bot, automatic) or WhatsApp (one tap, no Meta account).
   Texts come from src/domain/messaging.ts; the bot sends the same wording at 18:00. */
import { useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { dayPlanMessage, inviteMessage, telegramInviteUrl, whatsappUrl, type DayPlan } from '../../domain/messaging'
import type { CrewMember } from './schedule'

type Client = ReturnType<typeof createClient>
const BOT = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_TELEGRAM_BOT_USERNAME ?? '').replace(/^@/, '')

export function CrewContact({ client, member, company, plan, tomorrow, busy }: { client: Client; member: CrewMember; company: string; plan: DayPlan | null; tomorrow: string; busy: boolean }) {
  const [invite, setInvite] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'error' | 'copied'>('idle')
  const linked = !!member.telegram_linked_at
  const planUrl = whatsappUrl(member.phone, dayPlanMessage(member.name, plan, true, tomorrow))
  if (!member.active) return null
  if (!member.phone) return <span className="cs-contact"><small>Додайте телефон у профілі, щоб надсилати графік.</small></span>
  async function createInvite() {
    setState('busy')
    try {
      const { data, error } = await (client.rpc.bind(client) as unknown as (this: Client, f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>).call(client, 'create_crew_invite', { p_member_id: member.id })
      if (error || typeof data !== 'string') throw error
      setInvite(data); setState('idle')
    } catch { setState('error') }
  }
  const link = invite ? telegramInviteUrl(BOT, invite) : null
  const inviteWa = link ? whatsappUrl(member.phone, inviteMessage(member.name, company, link, true)) : null
  return <span className="cs-contact">
    <span className="cs-contact-row">
      {linked ? <span className="cs-badge ok" title="Бот надсилає графік щовечора о 18:00">Telegram ✓</span>
        : <button type="button" className="cs-profile" disabled={busy || state === 'busy'} onClick={() => void createInvite()}>{state === 'busy' ? 'Створюємо…' : 'Запросити в Telegram'}</button>}
      {planUrl && <a className="cs-profile wa" href={planUrl} target="_blank" rel="noopener noreferrer" title="Відкриє WhatsApp з готовим текстом графіка на завтра">WhatsApp: графік</a>}
    </span>
    {state === 'error' && <small className="cs-contact-err" role="alert">Не вдалося створити запрошення. Перевірте номер у профілі.</small>}
    {invite && !link && <small className="cs-contact-err" role="alert">Бот не налаштовано: у Vercel бракує VITE_TELEGRAM_BOT_USERNAME.</small>}
    {link && <span className="cs-invite" role="status">
      <small>Запрошення діє 7 днів. Надішліть його {member.name.split(' ')[0]}:</small>
      <span className="cs-contact-row">
        {inviteWa && <a className="cs-profile wa" href={inviteWa} target="_blank" rel="noopener noreferrer">Надіслати у WhatsApp</a>}
        <button type="button" className="cs-profile" onClick={() => { void navigator.clipboard?.writeText(link).then(() => setState('copied'), () => setState('error')) }}>{state === 'copied' ? 'Скопійовано ✓' : 'Копіювати посилання'}</button>
      </span>
    </span>}
  </span>
}
