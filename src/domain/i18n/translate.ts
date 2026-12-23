import dictionary from './csDictionary.json' with { type: 'json' }

const exact: Record<string, string> = dictionary.exact
const cyrillic = /[\u0400-\u04FF]/
const numberPattern = /\d[\d\s\u00a0\u202f.,:]*\d|\d/g
const missing = new Set<string>()
const sortedTerms = (terms: Record<string, string>) => Object.entries(terms).sort(([a], [b]) => b.length - a.length)
const phrases = sortedTerms(dictionary.phrases)
const lookup = (terms: Record<string, string>, key: string) => Object.hasOwn(terms, key) ? terms[key] : undefined

function exactOrTemplate(text: string): string | undefined {
  const match = lookup(exact, text)
  if (match !== undefined) return match
  const numbers = text.match(numberPattern) ?? []
  const template = lookup(exact, text.replace(numberPattern, '{n}'))
  let index = 0
  return template?.replace(/\{n\}/g, () => numbers[index++] ?? '{n}')
}

function replaceTerms(text: string, terms: [string, string][]): string {
  for (const [key, value] of terms) {
    if (!key) continue
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    text = text.replace(new RegExp('(?<!\\p{L})' + escaped + '(?!\\p{L})', 'gu'), () => value)
  }
  return text
}

export function translateCs(text: string, ownerTerms: Record<string, string> = {}): { text: string; missing: boolean } {
  if (!cyrillic.test(text)) return { text, missing: false }
  const trimmed = text.trim()
  const leading = text.slice(0, text.length - text.trimStart().length)
  const trailing = text.slice(text.trimEnd().length)
  let result = lookup(ownerTerms, trimmed) ?? exactOrTemplate(trimmed)
  if (result === undefined) {
    const replaced = replaceTerms(replaceTerms(trimmed, sortedTerms(ownerTerms)), phrases)
    result = exactOrTemplate(replaced) ?? replaced
  }
  if (cyrillic.test(result)) {
    missing.add(trimmed.replace(numberPattern, '{n}'))
    return { text, missing: true }
  }
  return { text: leading + result + trailing, missing: false }
}

export function missingCs(): string[] { return [...missing] }
export function resetMissingCs(): void { missing.clear() }
