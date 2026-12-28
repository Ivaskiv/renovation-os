/* «Відгуки»: what a person can send and what is attached automatically (the screen and the build, never tokens). */
export type FeedbackKind = 'idea' | 'bug' | 'praise'
export const KINDS: { id: FeedbackKind; icon: string; ua: string; cz: string; hint: [string, string] }[] = [
  { id: 'idea', icon: '💡', ua: 'Ідея', cz: 'Nápad', hint: ['Що додати або зробити зручніше?', 'Co přidat nebo zjednodušit?'] },
  { id: 'bug', icon: '🐞', ua: 'Помилка', cz: 'Chyba', hint: ['Що не спрацювало? Що ви натискали перед цим?', 'Co nefungovalo? Co jste předtím dělali?'] },
  { id: 'praise', icon: '❤️', ua: 'Похвала', cz: 'Pochvala', hint: ['Що вам сподобалось?', 'Co se vám líbilo?'] },
]
export const MIN_TEXT = 2, MAX_TEXT = 2000

/* The screen the person was on: the section only. A portal link (#portal=…) carries a secret token — never sent. */
export function pageOf(hash: string): string {
  const h = hash.replace(/^#/, '')
  if (h.startsWith('portal')) return 'portal'
  return h.split('?')[0].slice(0, 60) || 'overview'
}
export function validFeedback(text: string, rating: number | null): boolean {
  const t = text.trim()
  return t.length >= MIN_TEXT && t.length <= MAX_TEXT && (rating === null || (Number.isInteger(rating) && rating >= 1 && rating <= 5))
}
