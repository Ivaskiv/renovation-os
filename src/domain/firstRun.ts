/* UX-07: the first visit is not an empty screen — three short steps fill the app with the owner's own data:
   1) the first object, 2) up to three people of the crew, 3) Telegram (or the DEMO tour). Skippable at any step. */
export const FIRST_RUN_KEY = (tenantId: string) => `ros:first-run:${tenantId}`
export const MAX_FIRST_PEOPLE = 3

export function showFirstRun(a: { projectsReady: boolean; projects: number; demoMode: boolean; dismissed: boolean }): boolean {
  return a.projectsReady && a.projects === 0 && !a.demoMode && !a.dismissed
}

export type FirstPerson = { name: string; rate: string }
/* People to add: named rows only; rate in Kč/hour, 0 < rate ≤ 10 000, empty = not set yet. */
export function peopleFields(rows: readonly FirstPerson[]): { fields: { name: string; hourly_rate_cents: number | null }[]; bad: number[] } {
  const fields: { name: string; hourly_rate_cents: number | null }[] = [], bad: number[] = []
  rows.slice(0, MAX_FIRST_PEOPLE).forEach((r, i) => {
    const name = r.name.trim().slice(0, 120)
    if (!name) return
    const raw = r.rate.replace(/\s|\u00a0/g, '').replace(',', '.')
    const rate = raw ? Number(raw) : null
    if (rate !== null && (!Number.isFinite(rate) || rate <= 0 || rate > 10000)) { bad.push(i); return }
    fields.push({ name, hourly_rate_cents: rate === null ? null : Math.round(rate * 100) })
  })
  return { fields, bad }
}
