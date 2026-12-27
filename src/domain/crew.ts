/* Crew member profile (P12): one source for labels, validation and skill matching.
   Skills are codes of the company's approved specializations (tenant_specializations). */

export type Engagement = 'osvc' | 'dpp' | 'hpp' | 'fuska'
export type CrewProfile = { skills: string[]; hourly_rate_cents: number | null; speed: number; engagement: Engagement | null; daily_hours_limit: number }
export type Specialization = { code: string; name_uk: string; name_cs: string }

export const DEFAULT_PROFILE: CrewProfile = { skills: [], hourly_rate_cents: null, speed: 1, engagement: null, daily_hours_limit: 12 }
export const ENGAGEMENTS: Engagement[] = ['osvc', 'dpp', 'hpp', 'fuska']
export const ENGAGEMENT_LABEL: Record<Engagement, [string, string]> = {
  osvc: ['OSVČ (ФОП, фактура)', 'OSVČ (IČO, faktura)'],
  dpp: ['DPP (угода)', 'DPP (dohoda)'],
  hpp: ['Трудовий договір (HPP)', 'Pracovní smlouva (HPP)'],
  fuska: ['Фушка (разова робота)', 'Fuška (jednorázově)'],
}
/* Speed is relative to a normal pace: 1.0 = norm; the planner (P13) divides planned hours by it. */
export const SPEEDS: { value: number; label: [string, string] }[] = [
  { value: 0.8, label: ['Повільніше (0,8)', 'Pomaleji (0,8)'] },
  { value: 1, label: ['Норма (1,0)', 'Norma (1,0)'] },
  { value: 1.2, label: ['Швидше (1,2)', 'Rychleji (1,2)'] },
  { value: 1.5, label: ['Дуже швидко (1,5)', 'Velmi rychle (1,5)'] },
]
export const LIMIT_PRESETS = [8, 10, 12, 24]
export const MAX_SKILLS = 30

export type ProfileInput = { skills: string[]; rate: string; speed: number; engagement: string; limit: string }
export type ProfileErrors = Partial<Record<'rate' | 'speed' | 'limit' | 'skills' | 'engagement', true>>

/* Parses what the owner typed; returns the profile to save or the fields that are wrong. */
export function parseProfile(input: ProfileInput, approved: readonly string[]): { profile: CrewProfile; errors: ProfileErrors } {
  const errors: ProfileErrors = {}
  const rateText = input.rate.replace(/\s|\u00a0/g, '').replace(',', '.')
  let hourly_rate_cents: number | null = null
  if (rateText !== '') {
    if (!/^\d+(\.\d{1,2})?$/.test(rateText) || Number(rateText) > 10000) errors.rate = true
    else hourly_rate_cents = Math.round(Number(rateText) * 100)
  }
  const speed = Number(input.speed)
  if (!Number.isFinite(speed) || speed < 0.3 || speed > 2) errors.speed = true
  const limit = Number(input.limit)
  if (!Number.isInteger(limit) || limit < 1 || limit > 24) errors.limit = true
  const engagement = input.engagement === '' ? null : (ENGAGEMENTS as string[]).includes(input.engagement) ? input.engagement as Engagement : null
  if (input.engagement !== '' && engagement === null) errors.engagement = true
  const allowed = new Set(approved)
  const skills = [...new Set(input.skills)].filter(code => allowed.has(code)).sort()
  if (skills.length !== new Set(input.skills).size || skills.length > MAX_SKILLS) errors.skills = true
  return { profile: { skills, hourly_rate_cents, speed: errors.speed ? 1 : speed, engagement, daily_hours_limit: errors.limit ? 12 : limit }, errors }
}

export function profileInput(p: Partial<CrewProfile>): ProfileInput {
  return { skills: [...(p.skills ?? [])], rate: p.hourly_rate_cents == null ? '' : String(p.hourly_rate_cents / 100).replace('.', ','), speed: Number(p.speed ?? 1), engagement: p.engagement ?? '', limit: String(p.daily_hours_limit ?? 12) }
}

export function skillNames(codes: readonly string[], catalog: readonly Specialization[], ua: boolean): string[] {
  const byCode = new Map(catalog.map(s => [s.code, ua ? s.name_uk : s.name_cs]))
  return codes.map(code => byCode.get(code) ?? code)
}

export function rateLabel(cents: number | null, ua: boolean): string {
  if (cents == null) return ua ? 'ставка не вказана' : 'sazba neuvedena'
  return (cents / 100).toLocaleString('cs-CZ', { maximumFractionDigits: 2 }) + '\u00a0Kč/' + (ua ? 'год' : 'h')
}

/* People who can do a given skill, best first: has the skill, then faster, then cheaper. */
export function bestFor<T extends Partial<CrewProfile> & { id: string; active?: boolean }>(members: readonly T[], skill: string): T[] {
  return members.filter(m => m.active !== false && (m.skills ?? []).includes(skill))
    .sort((a, b) => (b.speed ?? 1) - (a.speed ?? 1) || (a.hourly_rate_cents ?? Infinity) - (b.hourly_rate_cents ?? Infinity))
}

/* Searchable list for the skill picker: matches Ukrainian, Czech or the code; selected first. */
export function filterSpecializations(catalog: readonly Specialization[], query: string, selected: readonly string[]): Specialization[] {
  const q = query.trim().toLocaleLowerCase()
  const chosen = new Set(selected)
  return catalog.filter(s => !q || s.name_uk.toLocaleLowerCase().includes(q) || s.name_cs.toLocaleLowerCase().includes(q) || s.code.includes(q))
    .sort((a, b) => Number(chosen.has(b.code)) - Number(chosen.has(a.code)) || a.name_uk.localeCompare(b.name_uk, 'uk'))
}
