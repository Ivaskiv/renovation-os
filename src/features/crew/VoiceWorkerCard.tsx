/* VOICE-01 on the site: the owner dictates (🎤) or types a sentence → the card fills itself → the owner checks
   and presses «Зберегти». Each new recording adds to what is already filled (it is sent as context). */
import { useEffect, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { ENGAGEMENTS, ENGAGEMENT_LABEL, SPEEDS } from '../../domain/crew'
import { VOICE_QUESTION, emptyVoiceForm, voiceFormFromDraft, voiceFormToDraft, voiceFormToFields, voiceMissing, type VoiceDraft, type VoiceForm } from '../../domain/voiceWorker'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; onSaved: (name: string) => void; onClose: () => void }

export function VoiceWorkerCard({ client, tenantId, onSaved, onClose }: Props) {
  const [form, setForm] = useState<VoiceForm>(emptyVoiceForm)
  const [heard, setHeard] = useState('')
  const [typed, setTyped] = useState('')
  const [state, setState] = useState<'idle' | 'recording' | 'thinking' | 'saving'>('idle')
  const [msg, setMsg] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  useEffect(() => () => recorder.current?.stream.getTracks().forEach(t => t.stop()), [])
  const canRecord = typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

  async function send(body: FormData | Record<string, unknown>) {
    setState('thinking'); setMsg('')
    const { data, error } = await client.functions.invoke('voice-command', { body })
    setState('idle')
    if (error || !data) { setMsg('Помічник зараз недоступний. Заповніть поля вручну або спробуйте за хвилину.'); return }
    const r = data as { text: string; draft: VoiceDraft; understood: boolean }
    setHeard(r.text)
    if (!r.text) { setMsg('Не почула слів. Спробуйте ще раз, ближче до мікрофона.'); return }
    if (!r.understood) setMsg('Не знайшла даних працівника в цих словах. Спробуйте: «Ігор Петренко, плиточник, 250 крон…»')
    setForm(f => voiceFormFromDraft(r.draft, f))
  }
  async function toggleRecord() {
    if (state === 'recording') { recorder.current?.stop(); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream); chunks.current = []
      rec.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data) }
      rec.onstop = () => {
        stream.getTracks().forEach(t => t.stop())
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' })
        const fd = new FormData(); fd.append('tenantId', tenantId); fd.append('audio', new File([blob], 'voice.' + (blob.type.includes('mp4') ? 'mp4' : 'webm'), { type: blob.type }))
        void send(fd)
      }
      recorder.current = rec; rec.start(); setState('recording')
      window.setTimeout(() => { if (rec.state === 'recording') rec.stop() }, 120000)
    } catch { setMsg('Немає доступу до мікрофона. Дозвольте його в браузері або напишіть текстом.') }
  }
  async function save() {
    const fields = voiceFormToFields(form)
    if (!fields) { setMsg('Вкажіть ім’я.'); return }
    setState('saving'); setMsg('')
    const { error } = await (client.rpc.bind(client) as unknown as (f: string, a: Record<string, unknown>) => Promise<{ error: unknown }>)('crew_add_member', { p_tenant_id: tenantId, p_fields: fields })
    setState('idle')
    if (error) { setMsg('Не вдалося зберегти. Перевірте ставку (до 10 000 Kč) і спробуйте ще раз.'); return }
    onSaved(String(fields.name))
  }

  const missing = voiceMissing(form), set = (k: keyof VoiceForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(f => ({ ...f, [k]: e.target.value }))
  const need = (k: keyof VoiceForm) => missing[0] === k ? 'vw-need' : ''
  const busy = state === 'thinking' || state === 'saving'
  return <section className="vw" aria-labelledby="vw-title">
    <div className="vw-head"><h3 id="vw-title">Новий працівник голосом</h3><button type="button" className="vw-close" aria-label="Закрити" onClick={onClose}>×</button></div>
    <p className="vw-lead">Натисніть 🎤 і скажіть, наприклад: «Ігор Петренко, плиточник, 250 крон на годину, працює швидко, телефон 777 123 456, DPP». Можна кілька разів — доповнюю картку.</p>
    <div className="vw-input">
      {canRecord && <button type="button" className={'vw-mic' + (state === 'recording' ? ' on' : '')} disabled={busy} onClick={() => void toggleRecord()} aria-pressed={state === 'recording'}>{state === 'recording' ? '■ Стоп' : '🎤 Говорити'}</button>}
      <input value={typed} placeholder="або напишіть тут" aria-label="Опис працівника текстом" onChange={e => setTyped(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && typed.trim()) { e.preventDefault(); void send({ tenantId, text: typed, context: voiceFormToDraft(form) }); setTyped('') } }} />
      <button type="button" className="home-btn" disabled={busy || !typed.trim()} onClick={() => { void send({ tenantId, text: typed, context: voiceFormToDraft(form) }); setTyped('') }}>Розібрати</button>
    </div>
    {state === 'recording' && <p className="vw-status" role="status">Слухаю… натисніть «Стоп», коли закінчите.</p>}
    {state === 'thinking' && <p className="vw-status" role="status">Розбираю…</p>}
    {heard && <p className="vw-heard">Почула: «{heard}»</p>}
    <div className="vw-grid">
      <label className={need('name')}>Ім’я та прізвище *<input value={form.name} maxLength={80} onChange={set('name')} /></label>
      <label className={need('trade')}>Спеціальність<input value={form.trade} maxLength={80} placeholder="плиточник" onChange={set('trade')} /></label>
      <label className={need('rate')}>Ставка, Kč/год<input value={form.rate} inputMode="decimal" placeholder="250" onChange={set('rate')} /></label>
      <label className={need('speed')}>Швидкість<select value={form.speed} onChange={set('speed')}><option value="">— не вказано —</option>{SPEEDS.map(s => <option key={s.value} value={String(s.value)}>{s.label[0]}</option>)}</select></label>
      <label className={need('phone')}>Телефон<input value={form.phone} inputMode="tel" placeholder="+420 777 123 456" onChange={set('phone')} /></label>
      <label className={need('engagement')}>Форма роботи<select value={form.engagement} onChange={set('engagement')}><option value="">— не вказано —</option>{ENGAGEMENTS.map(k => <option key={k} value={k}>{ENGAGEMENT_LABEL[k][0]}</option>)}</select></label>
      <label className={'vw-check ' + need('under_18')}><input type="checkbox" checked={form.under_18 === 'yes'} onChange={e => setForm(f => ({ ...f, under_18: e.target.checked ? 'yes' : 'no' }))} /> Молодше 18 років <small>день до 8 год; вік не зберігаємо</small></label>
    </div>
    {missing.length > 0 && <p className="vw-next">Ще не вказано: {missing.map(k => VOICE_QUESTION[k]).join(', ')}. Можна додати голосом або вписати — або зберегти як є.</p>}
    {msg && <p className="vw-msg" role="alert">{msg}</p>}
    <div className="vw-actions"><button type="button" className="home-btn" onClick={onClose}>Скасувати</button><button type="button" className="home-btn primary" disabled={busy || !form.name.trim()} onClick={() => void save()}>{state === 'saving' ? 'Зберігаю…' : 'Зберегти працівника'}</button></div>
  </section>
}
