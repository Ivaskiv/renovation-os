/* BUILD-STAMP (temporary): one line at the very top of every page, so the owner sees which build is open.
   Remove this file, its line in main.tsx and the define block in vite.config.ts when it is no longer needed. */
declare const __BUILD_TIME__: string
declare const __BUILD_COMMIT__: string
declare const __BUILD_BRANCH__: string
declare const __BUILD_ENV__: string

const label: Record<string, string> = { production: 'робоча версія', preview: 'тестова версія', development: 'розробка', local: 'локально' }

export function BuildStamp() {
  const time = new Date(__BUILD_TIME__).toLocaleString('uk-UA', { timeZone: 'Europe/Prague', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return <div className="build-stamp" role="note">Оновлено: {time} · {label[__BUILD_ENV__] ?? __BUILD_ENV__} · {__BUILD_BRANCH__} @ {__BUILD_COMMIT__}</div>
}
