/* UX-01: 5 places instead of 9 sections. The sections (and their #addresses) stay; the menu shows groups, and inside a
   group a row of tabs switches between its screens. One source for the sidebar, the phone's bottom bar and the tour. */
import type { Section } from '../app/navigation'

export type GroupId = 'today' | 'objects' | 'crew' | 'money' | 'more'
export type NavGroup = { id: GroupId; label: [string, string]; sections: Section[] }

export const NAV_GROUPS: NavGroup[] = [
  { id: 'today', label: ['Сьогодні', 'Dnes'], sections: ['overview'] },
  { id: 'objects', label: ['Об’єкти', 'Stavby'], sections: ['projects', 'handover'] },
  { id: 'crew', label: ['Бригада', 'Parta'], sections: ['shifts', 'finance'] },
  { id: 'money', label: ['Гроші', 'Peníze'], sections: ['invoices', 'reports', 'net'] },
  { id: 'more', label: ['Ще', 'Další'], sections: ['dna', 'growth'] },
]

/* Plain names of the screens inside the groups (tabs). */
export const SECTION_LABEL: Record<Section, [string, string]> = {
  overview: ['Сьогодні', 'Dnes'], projects: ['Об’єкти', 'Stavby'], handover: ['Приймання', 'Přejímky'],
  shifts: ['Графік', 'Rozvrh'], finance: ['Зарплати', 'Výplaty'], invoices: ['Фактури', 'Faktury'], reports: ['Звітність', 'Reporty'], net: ['Чистий дохід', 'Čistý zisk'],
  dna: ['Мої роботи й ціни', 'Moje práce a ceny'], growth: ['Як заробити більше', 'Jak vydělat víc'],
}

export const groupOf = (section: Section): NavGroup => NAV_GROUPS.find(g => g.sections.includes(section)) ?? NAV_GROUPS[0]
