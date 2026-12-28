/* VOICE-01 on the site: the "new worker" card ⇄ the draft the voice endpoint returns.
   The same fields as the bot (supabase/functions/_shared/workerDraft.ts); the database validates again on save. */
import type { Engagement } from './crew'

export type VoiceDraft = { name?: string; trade?: string; phone?: string; rate_kc?: number; speed?: number; engagement?: Engagement; under_18?: boolean }
export type VoiceForm = { name: string; trade: string; rate: string; speed: string; phone: string; engagement: '' | Engagement; under_18: '' | 'yes' | 'no' }
export const emptyVoiceForm: VoiceForm = { name: '', trade: '', rate: '', speed: '', phone: '', engagement: '', under_18: '' }
export const VOICE_QUESTION: Record<keyof VoiceForm, string> = { name: 'ім’я', trade: 'спеціальність', rate: 'ставка', speed: 'швидкість', phone: 'телефон', engagement: 'форма роботи', under_18: 'чи молодше 18' }
const ORDER: (keyof VoiceForm)[] = ['name', 'trade', 'rate', 'speed', 'phone', 'engagement', 'under_18']

/* New values from speech fill the card; what the owner already typed stays unless the new speech says otherwise. */
export function voiceFormFromDraft(d: VoiceDraft, prev: VoiceForm = emptyVoiceForm): VoiceForm {
  return {
    name: d.name ?? prev.name, trade: d.trade ?? prev.trade, phone: d.phone ?? prev.phone,
    rate: d.rate_kc !== undefined ? String(d.rate_kc).replace('.', ',') : prev.rate,
    speed: d.speed !== undefined ? String(d.speed) : prev.speed,
    engagement: d.engagement ?? prev.engagement,
    under_18: d.under_18 === undefined ? prev.under_18 : d.under_18 ? 'yes' : 'no',
  }
}
const rateOf = (s: string) => { const n = Number(s.replace(/\s/g, '').replace(',', '.')); return s.trim() && Number.isFinite(n) && n >= 0 ? n : undefined }

export function voiceFormToDraft(f: VoiceForm): VoiceDraft {
  const d: VoiceDraft = {}
  if (f.name.trim()) d.name = f.name.trim()
  if (f.trade.trim()) d.trade = f.trade.trim()
  if (f.phone.trim()) d.phone = f.phone.trim()
  const rate = rateOf(f.rate); if (rate !== undefined) d.rate_kc = rate
  if (f.speed) d.speed = Number(f.speed)
  if (f.engagement) d.engagement = f.engagement
  if (f.under_18) d.under_18 = f.under_18 === 'yes'
  return d
}

/* Fields for crew_add_member(); null while the name is empty. */
export function voiceFormToFields(f: VoiceForm): Record<string, unknown> | null {
  if (!f.name.trim()) return null
  const rate = rateOf(f.rate)
  return { name: f.name.trim(), trade: f.trade.trim() || null, phone: f.phone.trim() || null, hourly_rate_cents: rate === undefined ? null : Math.round(rate * 100),
    speed: f.speed ? Number(f.speed) : 1, engagement: f.engagement || null, under_18: f.under_18 === 'yes' }
}

export const voiceMissing = (f: VoiceForm) => ORDER.filter(k => !String(f[k]).trim())
