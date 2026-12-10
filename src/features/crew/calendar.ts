export function weekStart(date: Date): Date {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  day.setDate(day.getDate() - (day.getDay() + 6) % 7)
  return day
}
export function moveWeek(date: Date, weeks: number): Date {
  const day = weekStart(date)
  day.setDate(day.getDate() + weeks * 7)
  return day
}
export function projectColor(id: string): string {
  let hash = 0
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0
  return ['var(--project-1)', 'var(--project-2)', 'var(--project-3)', 'var(--project-4)'][hash % 4]
}

// Resolve palette collisions deterministically from the complete set of project IDs.
// With more projects than colors, reuse is unavoidable.
export function projectColorMap(ids: readonly string[]): Map<string, string> {
  const palette = ['var(--project-1)', 'var(--project-2)', 'var(--project-3)', 'var(--project-4)']
  const colors = new Map<string, string>()
  const occupied = new Set<string>()
  for (const id of [...new Set(ids)].sort()) {
    const preferred = projectColor(id)
    let index = palette.indexOf(preferred)
    if (occupied.size < palette.length) {
      while (occupied.has(palette[index])) index = (index + 1) % palette.length
      occupied.add(palette[index])
    }
    colors.set(id, palette[index])
  }
  return colors
}
