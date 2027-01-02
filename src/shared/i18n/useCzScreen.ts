import { useEffect } from 'react'
import { startCzScreen } from './czScreen'
import { startAutoTranslate } from './autoTranslate'

/* I18N-01/02: the whole page follows the chosen language — the dictionary first (czScreen.ts), then the AI for
   what the dictionary does not know (autoTranslate.ts). */
export function useCzScreen(language: string) {
  useEffect(() => {
    const cz = language === 'cz' || language === 'cs'
    const stopDict = cz ? startCzScreen(document.body) : undefined
    const stopAuto = startAutoTranslate(cz ? 'cz' : 'ua', document.body)
    return () => { stopAuto(); stopDict?.() }
  }, [language])
}
