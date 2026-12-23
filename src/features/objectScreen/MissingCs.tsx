import { useEffect, useState } from 'react'
import { missingCs } from '../../domain/i18n/translate'

export function MissingCs() {
  const [keys, setKeys] = useState(missingCs)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = missingCs()
      setKeys(previous => previous.length === current.length && previous.every((key, index) => key === current[index]) ? previous : current)
    }, 350)
    return () => window.clearInterval(timer)
  }, [])
  return <details data-component="MissingCs"><summary>Неперекладено ({keys.length})</summary><ul>{keys.map(key => <li key={key}>{key}</li>)}</ul></details>
}
