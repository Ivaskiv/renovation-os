import { useState, type InputHTMLAttributes } from 'react'
import { displayOwnerTerm } from '../../domain/i18n/dna'

export function DnaNameInput({ language, ownerTerms, value, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { language: 'ua' | 'cz'; ownerTerms: Record<string, string>; value: string }) {
  const [editing, setEditing] = useState(false)
  return <input {...props} value={editing && !props.readOnly ? value : displayOwnerTerm(value, language, ownerTerms)}
    onFocus={event => { setEditing(true); props.onFocus?.(event) }}
    onBlur={event => { setEditing(false); props.onBlur?.(event) }} />
}
