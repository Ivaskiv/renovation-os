import type { ObjectState } from '../objectScreen.ts'

export function objectUserTerms(s: ObjectState): string[] {
  return [s.project.name, s.project.customer, s.project.address,
    ...s.groups.flatMap(g => [g.name, ...g.rows.map(r => r.name)]),
    ...Object.values(s.costs).flatMap(g => g.rows.map(r => r.name))]
    .filter(Boolean).sort((a, b) => b.length - a.length)
}

/* Mixed messages must not translate names that happen to match a dictionary term. */
export function translateObjectCopy(text: string, t: (ua: string) => string, terms: string[]): string {
  const values: string[] = []
  let protectedText = text
  for (const value of terms) {
    if (!value || !protectedText.includes(value)) continue
    let token = '⟦' + String.fromCharCode(0xe000 + values.length) + '⟧'
    while (text.includes(token)) token += '⟧'
    values.push(value)
    protectedText = protectedText.split(value).join(token)
  }
  let translated = t(protectedText)
  for (const [index, value] of values.entries()) {
    let token = '⟦' + String.fromCharCode(0xe000 + index) + '⟧'
    while (text.includes(token)) token += '⟧'
    translated = translated.split(token).join(value)
  }
  return translated
}

const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }
const escaped: Record<string, string> = Object.fromEntries(Object.entries(entities).map(([key, value]) => [value, key]))

// The existing assistant emits HTML with escaped user data; only translate its text segments.
export function translateAssistantHtml(html: string, t: (ua: string) => string, terms: string[]): string {
  return html.split(/(<[^>]+>)/g).map((part, i) => {
    if (i % 2) return part
    const decoded = part.replace(/&(?:amp|lt|gt|quot|#39);/g, entity => entities[entity])
    const result = translateObjectCopy(decoded, t, terms)
    return result === decoded ? part : result.replace(/[&<>"']/g, char => escaped[char])
  }).join('')
}
