import { translateCs } from '../../domain/i18n/translate'

const identity = (ua: string) => ua
const cs = (ua: string) => translateCs(ua).text

export function useT(language: 'ua' | 'cz'): (ua: string) => string {
  return language === 'cz' ? cs : identity
}
