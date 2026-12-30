/* DEV-JOURNEY: the developer walks the whole worker path with two own phones — the owner here (this account),
   the worker in Telegram on the second phone. Each step is checked against the real data, so the panel shows
   what is done and what to do next. Pure: facts in, steps out. */
export type JourneyFacts = {
  member: { id: string; name: string; phone: string | null; telegram: boolean } | null
  assignedToday: string | null            // object name the worker is on today
  inviteMade: boolean                     // an invite link was created in this session
  openShift: { project: string; started: string } | null
  hoursToday: number | null               // hours written by the bot today
}
export type StepId = 'add' | 'schedule' | 'invite' | 'join' | 'start' | 'end'
export type JourneyStep = { id: StepId; done: boolean; current: boolean; where: 'here' | 'phone' }
export const STEP_ORDER: StepId[] = ['add', 'schedule', 'invite', 'join', 'start', 'end']

export const phoneOk = (p: string | null | undefined) => (p ?? '').replace(/\D/g, '').length >= 9

export function journeySteps(f: JourneyFacts): JourneyStep[] {
  const done: Record<StepId, boolean> = {
    add: !!f.member && phoneOk(f.member.phone),
    schedule: !!f.assignedToday,
    invite: !!f.member?.telegram || f.inviteMade,
    join: !!f.member?.telegram,
    start: !!f.openShift || (f.hoursToday ?? 0) > 0,
    end: (f.hoursToday ?? 0) > 0,
  }
  const current = STEP_ORDER.find(s => !done[s]) ?? null
  return STEP_ORDER.map(id => ({ id, done: done[id], current: id === current, where: id === 'join' || id === 'start' || id === 'end' ? 'phone' : 'here' }))
}
/* The worker the developer tests with: the one picked, else the newest active real worker with a phone. */
export function pickTestMember<T extends { id: string; phone: string | null; created_at: string }>(list: readonly T[], picked: string | null): T | null {
  return list.find(m => m.id === picked) ?? [...list].filter(m => phoneOk(m.phone)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
}
