/* «Відгуки» dialog: kind (idea / bug / praise), optional stars, text. Owner sends from the web, customers and workers
   from the portal — the caller passes `send`. Esc or the backdrop closes it; focus starts in the text. */
import { useEffect, useRef, useState } from 'react'
import { KINDS, MAX_TEXT, validFeedback, type FeedbackKind } from '../../domain/feedback'
import './feedback.css'

export type SendFeedback = (f: { kind: FeedbackKind; rating: number | null; body: string }) => Promise<'ok' | 'limit' | 'error'>
type Props = { lang: 'ua' | 'cz'; send: SendFeedback; onClose: () => void; who?: string }

export function FeedbackDialog({ lang, send, onClose, who }: Props) {
  const L = (u: string, c: string) => (lang === 'ua' ? u : c)
  const [kind, setKind] = useState<FeedbackKind>('idea'), [rating, setRating] = useState<number | null>(null), [body, setBody] = useState('')
  const [state, setState] = useState<'edit' | 'sending' | 'sent'>('edit'), [err, setErr] = useState('')
  const text = useRef<HTMLTextAreaElement>(null), close = useRef(onClose)
  useEffect(() => { close.current = onClose }, [onClose])
  /* Focus once on open; Esc closes. The latest onClose is read through a ref so a parent re-render never steals focus. */
  useEffect(() => { text.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])
  const k = KINDS.find(x => x.id === kind)!

  async function submit() {
    if (!validFeedback(body, rating)) { setErr(L('Напишіть хоча б кілька слів.', 'Napište prosím pár slov.')); return }
    setState('sending'); setErr('')
    const r = await send({ kind, rating, body: body.trim() }).catch(() => 'error' as const)
    if (r === 'ok') { setState('sent'); return }
    setState('edit'); setErr(r === 'limit' ? L('Сьогодні вже багато відгуків. Спробуйте завтра.', 'Dnes už bylo odesláno hodně zpráv. Zkuste to zítra.') : L('Не вдалося надіслати. Спробуйте ще раз.', 'Odeslání se nepodařilo. Zkuste to znovu.'))
  }

  return <div className="fb-backdrop" onClick={onClose}>
    <div className="fb-dialog" role="dialog" aria-modal="true" aria-labelledby="fb-title" onClick={e => e.stopPropagation()}>
      <button type="button" className="fb-x" aria-label={L('Закрити', 'Zavřít')} onClick={onClose}>×</button>
      {state === 'sent' ? <div className="fb-done"><p className="fb-big">🙏</p><h2 id="fb-title">{L('Дякуємо!', 'Děkujeme!')}</h2>
        <p>{L('Ми читаємо кожен відгук. Саме так застосунок стає кращим.', 'Čteme každou zprávu. Právě díky vám je aplikace lepší.')}</p>
        <button type="button" className="fb-primary" onClick={onClose}>{L('Закрити', 'Zavřít')}</button></div>
      : <>
        <h2 id="fb-title">{L('Відгук', 'Napište nám')}{who ? <small> · {who}</small> : null}</h2>
        <div className="fb-kinds" role="radiogroup" aria-label={L('Що це?', 'Co to je?')}>{KINDS.map(x => <button key={x.id} type="button" role="radio" aria-checked={kind === x.id} onClick={() => setKind(x.id)}><span aria-hidden="true">{x.icon}</span>{lang === 'ua' ? x.ua : x.cz}</button>)}</div>
        <div className="fb-stars" role="radiogroup" aria-label={L('Оцінка (необов’язково)', 'Hodnocení (nepovinné)')}>{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={String(n)} className={rating !== null && n <= rating ? 'on' : ''} onClick={() => setRating(rating === n ? null : n)}>★</button>)}<small>{L('оцінка — необов’язково', 'hodnocení — nepovinné')}</small></div>
        <textarea ref={text} rows={5} maxLength={MAX_TEXT} placeholder={k.hint[lang === 'ua' ? 0 : 1]} aria-label={L('Текст', 'Text')} value={body} onChange={e => setBody(e.target.value)} />
        <p className="fb-note">{L('Разом із текстом надсилаємо лише назву екрана й версію застосунку, щоб швидше знайти проблему.', 'S textem posíláme jen název obrazovky a verzi aplikace, abychom problém našli rychleji.')}</p>
        {err && <p className="fb-err" role="alert">{err}</p>}
        <div className="fb-actions"><button type="button" className="fb-primary" disabled={state === 'sending' || !body.trim()} onClick={() => void submit()}>{state === 'sending' ? L('Надсилаємо…', 'Odesíláme…') : L('Надіслати', 'Odeslat')}</button><button type="button" onClick={onClose}>{L('Скасувати', 'Zrušit')}</button></div>
      </>}
    </div>
  </div>
}
