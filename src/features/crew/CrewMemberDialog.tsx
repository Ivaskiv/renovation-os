/* Crew member profile dialog (P12): skills from approved specializations, rate, speed, form, daily limit.
   Validation lives in src/domain/crew.ts; this component only shows it and calls onSave. */
import { useEffect, useRef, useState } from 'react'
import { EngagementAdvisor } from './EngagementAdvisor'
import { parseEquipment, parseFacts, type Equipment, type WorkerFacts } from '../../domain/engagementAdvisor'
import { RATES } from '../../domain/payroll'
import { ENGAGEMENTS, ENGAGEMENT_LABEL, LIMIT_PRESETS, SPEEDS, filterSpecializations, parseProfile, profileInput, type CrewProfile, type Specialization } from '../../domain/crew'

export type EditableMember = { id: string; name: string; phone: string | null; trade: string | null; contact_channel?: 'telegram' | 'whatsapp' | null; telegram_linked_at?: string | null; tax_declaration?: boolean; work_facts?: unknown; equipment?: unknown; under_18?: boolean } & Partial<CrewProfile>
type Props = { member: EditableMember; catalog: Specialization[]; catalogState: 'loading' | 'ready' | 'error'; busy: boolean
  onSave: (patch: { name: string; phone: string | null; contact_channel: 'telegram' | 'whatsapp' | null; tax_declaration?: boolean; under_18?: boolean; work_facts?: WorkerFacts; equipment?: Equipment } & CrewProfile) => Promise<boolean>; onClose: () => void; extra?: React.ReactNode }

export function CrewMemberDialog({ member, catalog, catalogState, busy, onSave, onClose, extra }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(member.name)
  const [phone, setPhone] = useState(member.phone ?? '')
  const [channel, setChannel] = useState<'' | 'telegram' | 'whatsapp'>(member.contact_channel ?? '')
  const [input, setInput] = useState(() => profileInput(member))
  const [declaration, setDeclaration] = useState(member.tax_declaration === true)
  const [minor, setMinor] = useState(member.under_18 === true)
  const [facts, setFacts] = useState(() => parseFacts(member.work_facts))
  const [equipment, setEquipment] = useState(() => parseEquipment(member.equipment))
  const [hours, setHours] = useState(80)
  const years = RATES.map(r => r.year)
  const [year, setYear] = useState(() => { const now = new Date(); const y = now.getFullYear() + (now.getMonth() === 11 ? 1 : 0); return years.includes(y) ? y : years[years.length - 1] })
  const [query, setQuery] = useState('')
  const [tried, setTried] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => { const el = dialog.current; if (el && !el.open) el.showModal(); return () => { if (el?.open) el.close() } }, [])
  const approved = catalog.map(s => s.code)
  const { profile, errors } = parseProfile(input, approved)
  const nameBad = !name.trim()
  const shown = filterSpecializations(catalog, query, input.skills).slice(0, 40)
  const toggle = (code: string) => setInput(v => ({ ...v, skills: v.skills.includes(code) ? v.skills.filter(c => c !== code) : [...v.skills, code] }))
  async function save(event: React.FormEvent) {
    event.preventDefault(); setTried(true)
    if (nameBad || Object.keys(errors).length || busy) return
    setFailed(false)
    const ok = await onSave({ name: name.trim(), phone: phone.trim() || null, contact_channel: channel || null, ...profile,
      ...(member.under_18 !== undefined || minor ? { under_18: minor, daily_hours_limit: minor ? Math.min(profile.daily_hours_limit, 8) : profile.daily_hours_limit } : {}), ...(member.tax_declaration !== undefined || declaration ? { tax_declaration: declaration } : {}),
      ...(member.work_facts !== undefined ? { work_facts: facts, equipment } : {}) })
    if (ok) onClose(); else setFailed(true)
  }
  return <dialog ref={dialog} className="crew-dialog" aria-labelledby="crew-dialog-title" onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <form onSubmit={event => void save(event)}>
      <div className="crew-dialog-head"><h2 id="crew-dialog-title">Профіль працівника</h2><button type="button" className="modal-close" aria-label="Закрити" disabled={busy} onClick={onClose}><span aria-hidden="true">×</span></button></div>
      <div className="crew-dialog-grid">
        <label>Ім'я<input value={name} maxLength={120} onChange={e => setName(e.target.value)} aria-invalid={tried && nameBad} /></label>
        <label>Телефон<input value={phone} maxLength={40} inputMode="tel" placeholder="+420 777 123 456" onChange={e => setPhone(e.target.value)} /></label>
        <label>Як писати<select value={channel} onChange={e => setChannel(e.target.value as '' | 'telegram' | 'whatsapp')}><option value="">— не вказано —</option><option value="telegram">Telegram (бот сам)</option><option value="whatsapp">WhatsApp (власник одним натисканням)</option></select><small>{member.telegram_linked_at ? 'Telegram підключено ✓' : 'Telegram підключиться, коли людина відкриє запрошення.'}</small></label>
        <label className="crew-dialog-check crew-dialog-minor"><input type="checkbox" checked={minor} onChange={e => setMinor(e.target.checked)} /> Молодше 18 років <small>день не більше 8 год (zákoník práce § 79a). Вік не зберігаємо.</small></label>
        <label>Ставка, Kč/год<input value={input.rate} inputMode="decimal" placeholder="напр. 350" onChange={e => setInput(v => ({ ...v, rate: e.target.value }))} aria-invalid={!!errors.rate} />{errors.rate && <small className="crew-dialog-err">Число до 10 000, наприклад 350 або 350,50</small>}</label>
        <label>Форма роботи<select value={input.engagement} onChange={e => setInput(v => ({ ...v, engagement: e.target.value }))}><option value="">— не вказано —</option>{ENGAGEMENTS.map(k => <option key={k} value={k}>{ENGAGEMENT_LABEL[k][0]}</option>)}</select>
          {(input.engagement === 'dpp' || input.engagement === 'hpp') && <label className="crew-dialog-check"><input type="checkbox" checked={declaration} onChange={e => setDeclaration(e.target.checked)} /> Підписав prohlášení poplatníka (знижка 2 570 Kč)</label>}</label>
        <label>Швидкість<select value={String(input.speed)} onChange={e => setInput(v => ({ ...v, speed: Number(e.target.value) }))}>{(SPEEDS.some(s => s.value === input.speed) ? SPEEDS : [...SPEEDS, { value: input.speed, label: [`Своя (${input.speed})`, ''] as [string, string] }]).map(s => <option key={s.value} value={s.value}>{s.label[0]}</option>)}</select><small>Відносно звичайного темпу; планувальник ділить години на це число.</small></label>
        <label>Ліміт годин на день<input type="number" min={1} max={24} value={input.limit} onChange={e => setInput(v => ({ ...v, limit: e.target.value }))} aria-invalid={!!errors.limit} />
          <span className="crew-dialog-presets">{LIMIT_PRESETS.map(n => <button key={n} type="button" aria-pressed={input.limit === String(n)} onClick={() => setInput(v => ({ ...v, limit: String(n) }))}>{n}{n === 24 ? ' · охорона' : ''}</button>)}</span></label>
      </div>
      <EngagementAdvisor facts={facts} equipment={equipment} rateCents={profile.hourly_rate_cents} hours={hours} year={year} years={years}
        onFacts={setFacts} onEquipment={setEquipment} onHours={setHours} onYear={setYear} chosen={input.engagement}
        onPick={k => setInput(v => ({ ...v, engagement: k }))} />
      <fieldset className="crew-dialog-skills"><legend>Навички <small>зі словника спеціалізацій · обрано {input.skills.length}</small></legend>
        {catalogState === 'loading' && <p role="status">Завантажуємо спеціалізації…</p>}
        {catalogState === 'error' && <p role="alert">Не вдалося завантажити спеціалізації. Навички можна додати пізніше.</p>}
        {catalogState === 'ready' && catalog.length === 0 && <p>Підтверджених спеціалізацій ще немає. Імпортуйте й підтвердьте їх у «Довіднику спеціалізацій» нижче на сторінці.</p>}
        {catalogState === 'ready' && catalog.length > 0 && <>
          <input type="search" placeholder="Пошук: плитка, obklad, електрика…" value={query} onChange={e => setQuery(e.target.value)} aria-label="Пошук спеціалізації" />
          <div className="crew-dialog-chips">{shown.map(s => <button key={s.code} type="button" aria-pressed={input.skills.includes(s.code)} onClick={() => toggle(s.code)} title={s.name_cs}>{s.name_uk}</button>)}</div>
          {member.trade && input.skills.length === 0 && <small>Раніше вказано текстом: «{member.trade}». Оберіть відповідні навички зі списку.</small>}
        </>}
      </fieldset>
      {extra}
      {failed && <p className="crew-dialog-err" role="alert">Не вдалося зберегти. Перевірте з'єднання й спробуйте ще раз.</p>}
      <div className="crew-dialog-actions"><button type="button" className="home-btn" disabled={busy} onClick={onClose}>Скасувати</button><button type="submit" className="home-btn primary" disabled={busy}>{busy ? 'Зберігаємо…' : 'Зберегти'}</button></div>
    </form>
  </dialog>
}
