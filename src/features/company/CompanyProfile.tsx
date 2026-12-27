import { useEffect, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language } from '../estimates'
import type { RequiredField } from './requiredFields'

const profileFields = ['legal_name', 'ico', 'dic', 'street_address', 'city', 'postal_code', 'country_code', 'contact_name', 'phone', 'contact_email', 'bank_account', 'iban', 'registry_details'] as const
type ProfileField = typeof profileFields[number]
type CompanyProfile = Record<ProfileField, string> & { vat_status: 'UNKNOWN' | 'PAYER' | 'NON_PAYER' }
type CompanyProfileTable = {
  select: (columns: string) => { eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> } }
  upsert: (value: Record<string, string | null>, options: { onConflict: string }) => { select: (columns: string) => { single: () => PromiseLike<{ data: unknown; error: unknown }> } }
}
function emptyCompanyProfile(): CompanyProfile {
  return { legal_name: '', ico: '', dic: '', street_address: '', city: '', postal_code: '', country_code: '', contact_name: '', phone: '', contact_email: '', bank_account: '', iban: '', registry_details: '', vat_status: 'UNKNOWN' }
}
async function readCompanyProfile(client: ReturnType<typeof createClient>, tenantId: string): Promise<CompanyProfile | null> {
  const table = client.from('tenant_company_profiles') as unknown as CompanyProfileTable
  const { data, error } = await table.select('*').eq('tenant_id', tenantId).maybeSingle()
  if (error) throw new Error('Profile read failed')
  if (data === null) return null
  if (!data || typeof data !== 'object' || !('tenant_id' in data) || data.tenant_id !== tenantId || !('vat_status' in data) || (data.vat_status !== 'UNKNOWN' && data.vat_status !== 'PAYER' && data.vat_status !== 'NON_PAYER')) throw new Error('Invalid profile')
  const profile = emptyCompanyProfile(); profile.vat_status = data.vat_status
  for (const field of profileFields) {
    if (!(field in data)) throw new Error('Missing profile field')
    const value = (data as Record<string, unknown>)[field]
    if (value !== null && typeof value !== 'string') throw new Error('Invalid profile field')
    profile[field] = value ?? ''
  }
  return profile
}
async function saveCompanyProfile(client: ReturnType<typeof createClient>, tenantId: string, profile: CompanyProfile): Promise<CompanyProfile> {
  const payload: Record<string, string | null> = { tenant_id: tenantId, vat_status: profile.vat_status }
  for (const field of profileFields) payload[field] = profile[field].trim() || null
  const table = client.from('tenant_company_profiles') as unknown as CompanyProfileTable
  const response = await table.upsert(payload, { onConflict: 'tenant_id' }).select('tenant_id').single()
  const row: unknown = response.data
  if (response.error || !row || typeof row !== 'object' || !('tenant_id' in row) || row.tenant_id !== tenantId) throw new Error('Profile save unconfirmed')
  const saved = await readCompanyProfile(client, tenantId)
  if (!saved || saved.vat_status !== profile.vat_status || profileFields.some(field => saved[field] !== (payload[field] ?? ''))) throw new Error('Profile refresh unconfirmed')
  return saved
}

export function CompanyProfileEditor({ client, tenantId, language, startEditing = false, onSaved, required = [], saveLabel }: { client: ReturnType<typeof createClient>; tenantId: string; language: Language; startEditing?: boolean; onSaved?: () => void; required?: readonly RequiredField[]; saveLabel?: string }) {
  const c = language === 'ua'
    ? { title: 'Реквізити компанії', edit: 'РЕДАГУВАТИ РЕКВІЗИТИ', save: 'ЗБЕРЕГТИ', cancel: 'СКАСУВАТИ', retry: 'СПРОБУВАТИ ЩЕ РАЗ', loading: 'Завантаження…', saved: 'Реквізити збережено.', error: 'Не вдалося підтвердити дані. Перевірте з’єднання та спробуйте ще раз.', vat: 'Платник ПДВ', choices: ['Не вказано', 'Платник', 'Не платник'], labels: ['Офіційна назва', 'IČO', 'DIČ', 'Вулиця та будинок', 'Місто', 'Поштовий індекс', 'Код країни', 'Контактна особа', 'Телефон', 'Контактний email', 'Банківський рахунок', 'IBAN', 'Реєстраційні дані'] }
    : { title: 'Firemní údaje', edit: 'UPRAVIT ÚDAJE', save: 'ULOŽIT', cancel: 'ZRUŠIT', retry: 'ZKUSIT ZNOVU', loading: 'Načítání…', saved: 'Údaje byly uloženy.', error: 'Údaje se nepodařilo potvrdit. Zkontrolujte připojení a zkuste to znovu.', vat: 'Plátce DPH', choices: ['Neuvedeno', 'Plátce', 'Neplátce'], labels: ['Obchodní název', 'IČO', 'DIČ', 'Ulice a číslo', 'Město', 'PSČ', 'Kód země', 'Kontaktní osoba', 'Telefon', 'Kontaktní e-mail', 'Bankovní účet', 'IBAN', 'Údaje v rejstříku'] }
  const [draft, setDraft] = useState<CompanyProfile>(emptyCompanyProfile)
  const [saved, setSaved] = useState<CompanyProfile | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [editing, setEditing] = useState(startEditing)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<'saved' | 'error' | null>(null)
  const [revision, setRevision] = useState(0)
  const lock = useRef(false)
  const generation = useRef(0)
  useEffect(() => {
    const tracker = generation; const current = ++tracker.current
    readCompanyProfile(client, tenantId).then(result => { if (tracker.current === current) { const value = result ?? emptyCompanyProfile(); setSaved(value); setDraft(value); setState('ready') } }).catch(() => { if (tracker.current === current) setState('error') })
    return () => { tracker.current++ }
  }, [client, tenantId, revision])
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || state !== 'ready') return
    lock.current = true; setBusy(true); setMessage(null); const current = generation.current
    try { const value = await saveCompanyProfile(client, tenantId, draft); if (generation.current === current) { setSaved(value); setDraft(value); setEditing(false); setMessage('saved'); onSaved?.() } }
    catch { if (generation.current === current) setMessage('error') }
    finally { lock.current = false; if (generation.current === current) setBusy(false) }
  }
  return <section className="company-profile"><h2>{c.title}</h2>{state === 'loading' && <p role="status">{c.loading}</p>}{state === 'error' && <><p role="alert">{c.error}</p><button type="button" className="details-button" onClick={() => { setState('loading'); setRevision(value => value + 1) }}>{c.retry}</button></>}{state === 'ready' && <><form onSubmit={event => void save(event)}><div className="company-profile-grid">{profileFields.filter(field => !required.length || (required as readonly string[]).includes(field) || field === 'iban' || field === 'dic' || field === 'street_address' || field === 'city' || field === 'postal_code').map(field => { const index = profileFields.indexOf(field); const need = (required as readonly string[]).includes(field) && !draft[field].trim() && !(field === 'bank_account' && draft.iban.trim())
  return <label key={field} className={need ? 'company-need' : undefined}>{c.labels[index]}{(required as readonly string[]).includes(field) ? ' *' : ''}<input type={field === 'contact_email' ? 'email' : 'text'} value={draft[field]} readOnly={!editing || busy} aria-invalid={need} placeholder={field === 'ico' ? '12345678' : field === 'bank_account' ? '123456789/0800' : field === 'iban' ? 'CZ65 0800 0000 1920 0014 5399' : undefined} onChange={event => setDraft(previous => ({ ...previous, [field]: event.target.value }))} /></label> })}<label>{c.vat}<select disabled={!editing || busy} value={draft.vat_status} onChange={event => setDraft(previous => ({ ...previous, vat_status: event.target.value as CompanyProfile['vat_status'] }))}><option value="UNKNOWN">{c.choices[0]}</option><option value="PAYER">{c.choices[1]}</option><option value="NON_PAYER">{c.choices[2]}</option></select></label></div>{editing ? <div className="company-profile-actions"><button type="submit" className="new-project-button" disabled={busy}>{saveLabel ?? c.save}</button><button type="button" className="details-button" disabled={busy} onClick={() => { if (saved) setDraft(saved); setEditing(false); setMessage(null) }}>{c.cancel}</button></div> : <button type="button" className="new-project-button" onClick={() => { setEditing(true); setMessage(null) }}>{c.edit}</button>}</form>{message && <p role={message === 'error' ? 'alert' : 'status'}>{message === 'error' ? c.error : c.saved}</p>}</>}</section>
}

