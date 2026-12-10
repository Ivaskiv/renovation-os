type SaveState = 'dirty' | 'saving' | 'saved' | 'error'

export function SaveButton({ state, language, type, disabled, onClick, form }: { state: SaveState; language: 'ua' | 'cz'; type: 'button' | 'submit'; disabled?: boolean; onClick?: () => void; form?: string }) {
  const ua = language === 'ua'
  const label = state === 'saving' ? (ua ? 'ЗБЕРІГАЄТЬСЯ…' : 'UKLÁDÁ SE…') : state === 'saved' ? (ua ? 'ЗБЕРЕЖЕНО' : 'ULOŽENO') : state === 'error' ? (ua ? 'СПРОБУВАТИ ЩЕ РАЗ' : 'ZKUSIT ZNOVU') : (ua ? 'ЗБЕРЕГТИ' : 'ULOŽIT')
  if (state === 'saved') return <span className="save-state save-state--saved" role="status"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>{label}</span>
  return <button form={form} type={type} className={`new-project-button save-state save-state--${state}`} disabled={disabled || state === 'saving'} onClick={onClick}>
    {state === 'saving' ? <span className="save-state-spinner" aria-hidden="true" /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 3h13l3 3v15H4zM7 3v6h9V3M7 21v-8h10v8" /></svg>}{label}
  </button>
}
