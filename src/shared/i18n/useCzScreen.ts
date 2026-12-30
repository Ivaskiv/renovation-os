import { useEffect } from 'react'
import { startCzScreen } from './czScreen'

/* I18N-01: the whole page follows the chosen language (see czScreen.ts). */
export function useCzScreen(language: string) {
  useEffect(() => (language === 'cz' || language === 'cs' ? startCzScreen(document.body) : undefined), [language])
}
