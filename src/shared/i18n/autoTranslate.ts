/* I18N-02: the last mile. What the dictionary (czScreen) cannot translate — the owner's own words, project and
   customer names, estimate rows — is translated by the AI once, cached on this device and applied in place.
   Works both ways: on the Czech screen Ukrainian text becomes Czech; on the Ukrainian screen Czech sentences
   become Ukrainian. Inputs, editable areas and translate="no" are never touched. Switching language restores originals. */
export type Remote = (texts: string[], to: 'cz' | 'ua') => Promise<Record<string, string>>
let remote: Remote | null = null
export function setAutoTranslate(fn: Remote | null) { remote = fn }

const CYR = /[\u0400-\u04FF]/
const CZ_MARK = /[ěščřžůĚŠČŘŽŮ]|[áíéýú][a-zěščřžýáíéůú]/i
const SKIP = 'input, textarea, select, script, style, code, [contenteditable="true"], [translate="no"]'
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt']
const KEY = 'i18n-auto-v1'

const LAT: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'je', ж: 'ž', з: 'z', и: 'y', і: 'i', ї: 'ji', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'ch', ц: 'c', ч: 'č', ш: 'š', щ: 'šč', ь: '', ю: 'ju', я: 'ja', ы: 'y', э: 'e', ъ: '', ё: 'jo', "'": '', '’': '' }
/* A person's name («Віра», «Роман Іваськів») is written in Latin letters, not translated. */
export function nameLatin(s: string): string | null {
  const t = s.trim()
  if (!/^[\u0400-\u04FF'’-]+( [\u0400-\u04FF'’-]+){0,2}$/.test(t) || !t.split(' ').every(w => /^[\u0400-\u042F\u0404\u0406\u0407\u0490]/.test(w))) return null
  return s.replace(/[\u0400-\u04FF'’]/g, ch => { const l = LAT[ch.toLowerCase()] ?? ch; return ch === ch.toLowerCase() ? l : l.charAt(0).toUpperCase() + l.slice(1) })
}
export function needs(text: string, to: 'cz' | 'ua'): boolean {
  const t = text.trim()
  if (t.length < 2 || t.length > 200) return false
  if (to === 'cz') return CYR.test(t)
  /* Ukrainian screen: only Czech sentences (3+ words with Czech letters), never addresses or names */
  return !CYR.test(t) && CZ_MARK.test(t) && t.split(/\s+/).length >= 3 && !/\d{3}\s?\d{2}\b|\bPraha\b|ulice|\bč\.\s?p\./i.test(t)
}

function load(): Record<string, string> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, string> } catch { return {} } }
function save(c: Record<string, string>) { try { const k = Object.keys(c); if (k.length > 3000) for (const x of k.slice(0, k.length - 3000)) delete c[x]; localStorage.setItem(KEY, JSON.stringify(c)) } catch { /* private mode */ } }

export function startAutoTranslate(to: 'cz' | 'ua', root: Node = document.body): () => void {
  const cache = load(), pending = new Set<string>(), failed = new Set<string>()
  const texts = new Map<Text, { orig: string; shown: string }>(), attrs = new Map<Element, Map<string, { orig: string; shown: string }>>()
  let timer: ReturnType<typeof setTimeout> | undefined, busy = false, live = true
  const key = (t: string) => to + '|' + t.trim()
  const known = (value: string): string | null => {
    const t = value.trim(), hit = cache[key(t)] ?? (to === 'cz' ? nameLatin(t) : null)
    return hit ? value.replace(t, hit) : null
  }
  const ask = (value: string) => { const t = value.trim(); if (!failed.has(t)) { pending.add(t); if (!timer) timer = setTimeout(flush, 700) } }
  const doText = (node: Text) => {
    const v = node.nodeValue ?? ''
    if (!needs(v, to) || !node.parentElement || node.parentElement.closest(SKIP)) return
    const shown = known(v)
    if (shown === null) { ask(v); return }
    busy = true; texts.set(node, { orig: v, shown }); node.nodeValue = shown; busy = false
  }
  const doAttrs = (el: Element) => {
    if (el.closest('[translate="no"]')) return
    for (const n of ATTRS) {
      const v = el.getAttribute(n); if (!v || !needs(v, to)) continue
      const shown = known(v); if (shown === null) { ask(v); continue }
      const m = attrs.get(el) ?? new Map(); m.set(n, { orig: v, shown }); attrs.set(el, m)
      busy = true; el.setAttribute(n, shown); busy = false
    }
  }
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { doText(node as Text); return }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as Element
    if (el.matches('script, style, [translate="no"]')) return
    doAttrs(el)
    for (let c = el.firstChild; c; c = c.nextSibling) walk(c)
  }
  async function flush() {
    timer = undefined
    if (!remote || !live || !pending.size) { pending.clear(); return }
    const batch = [...pending].slice(0, 50); batch.forEach(t => pending.delete(t))
    try {
      const got = await remote(batch, to)
      for (const t of batch) { const v = got[t]; if (typeof v === 'string' && v.trim() && v.trim() !== t) cache[key(t)] = v.trim(); else failed.add(t) }
      save(cache)
    } catch { batch.forEach(t => failed.add(t)) }
    if (live) walk(root)
    if (pending.size) timer = setTimeout(flush, 300)
  }
  const observer = new MutationObserver(records => {
    if (busy) return
    for (const r of records) {
      if (r.type === 'characterData') doText(r.target as Text)
      else if (r.type === 'attributes') doAttrs(r.target as Element)
      else r.addedNodes.forEach(walk)
    }
  })
  /* after the dictionary pass (czScreen) has run */
  const start = setTimeout(() => { walk(root); observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS }) }, 0)
  return () => {
    live = false; clearTimeout(start); clearTimeout(timer); observer.disconnect()
    for (const [n, s] of texts) if (n.isConnected && n.nodeValue === s.shown) n.nodeValue = s.orig
    for (const [el, m] of attrs) for (const [n, s] of m) if (el.getAttribute(n) === s.shown) el.setAttribute(n, s.orig)
  }
}
