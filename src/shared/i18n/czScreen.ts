import { translateCs } from '../../domain/i18n/translate'

/* I18N-01: when Czech is chosen, every Ukrainian text on screen goes through the Czech dictionary —
   including text a component forgot to translate. A text the dictionary does not fully know stays as it is
   (names, the owner's own words): never half-translated. Switching back to Ukrainian restores the originals.
   Inputs, editable areas and anything marked translate="no" are never touched. */
const CYR = /[\u0400-\u04FF]/
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt']
const SKIP = 'input, textarea, script, style, [contenteditable="true"], [translate="no"]'

type Shown = { orig: string; shown: string }

export function startCzScreen(root: Node = document.body): () => void {
  const texts = new Map<Text, Shown>()
  const attrs = new Map<Element, Map<string, Shown>>()
  let busy = false

  const fix = (value: string | null) => {
    if (!value || !CYR.test(value)) return null
    const result = translateCs(value)
    return result.missing || result.text === value ? null : result.text
  }
  const doText = (node: Text) => {
    const parent = node.parentElement
    if (!parent || parent.closest(SKIP)) return
    const shown = fix(node.nodeValue)
    if (shown === null) return
    texts.set(node, { orig: node.nodeValue ?? '', shown })
    node.nodeValue = shown
  }
  const doAttrs = (el: Element) => {
    if (el.closest('[translate="no"]')) return
    for (const name of ATTRS) {
      const shown = fix(el.getAttribute(name))
      if (shown === null) continue
      const map = attrs.get(el) ?? new Map<string, Shown>()
      map.set(name, { orig: el.getAttribute(name) ?? '', shown })
      attrs.set(el, map)
      el.setAttribute(name, shown)
    }
  }
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { doText(node as Text); return }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as Element
    if (el.matches('script, style, [translate="no"]')) return
    doAttrs(el)
    for (let child = el.firstChild; child; child = child.nextSibling) walk(child)
  }
  const prune = () => {
    if (texts.size < 4000) return
    for (const node of texts.keys()) if (!node.isConnected) texts.delete(node)
    for (const el of attrs.keys()) if (!el.isConnected) attrs.delete(el)
  }
  const observer = new MutationObserver(records => {
    if (busy) return
    busy = true
    try {
      for (const r of records) {
        if (r.type === 'characterData') doText(r.target as Text)
        else if (r.type === 'attributes') doAttrs(r.target as Element)
        else r.addedNodes.forEach(walk)
      }
      prune()
    } finally { busy = false }
  })
  walk(root)
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
  return () => {
    observer.disconnect()
    for (const [node, s] of texts) if (node.isConnected && node.nodeValue === s.shown) node.nodeValue = s.orig
    for (const [el, map] of attrs) for (const [name, s] of map) if (el.getAttribute(name) === s.shown) el.setAttribute(name, s.orig)
    texts.clear(); attrs.clear()
  }
}
