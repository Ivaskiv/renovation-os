/* VOICE-EVERYWHERE: one 🎤 for every free-text field of the owner app (also inside Telegram).
   Focus a field → the button appears at its right edge → tap, speak, tap again → the words land at the cursor.
   Recording goes to the voice-command function (mode=dictate, owners only). A field opts out with data-no-voice. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { dictatable, insertWords, DICTATION_MAX_MS } from '../../domain/dictation'
import './dictation.css'

type Field = HTMLInputElement | HTMLTextAreaElement
type Props = { client: ReturnType<typeof createClient>; tenantId: string; language: 'ua' | 'cz' }

function setValue(el: Field, value: string, cursor: number) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)   // React-controlled fields see a real input event
  el.dispatchEvent(new Event('input', { bubbles: true }))
  try { el.setSelectionRange(cursor, cursor) } catch { /* some input types have no selection */ }
}

export function Dictation({ client, tenantId, language }: Props) {
  const ua = language === 'ua'
  const [field, setField] = useState<Field | null>(null), [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const [state, setState] = useState<'idle' | 'recording' | 'thinking'>('idle'), [hint, setHint] = useState('')
  const box = useRef<HTMLDivElement>(null), target = useRef<Field | null>(null), rec = useRef<MediaRecorder | null>(null), chunks = useRef<Blob[]>([])
  const canRecord = typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

  const place = useCallback((el: Field | null) => {
    if (!el) { setPos(null); return }
    const r = el.getBoundingClientRect()
    if (r.width < 120 || r.bottom < 0 || r.top > window.innerHeight) { setPos(null); return }
    const size = 34, top = el instanceof HTMLTextAreaElement ? r.bottom - size - 6 : r.top + (r.height - size) / 2
    setPos({ top: Math.round(top), left: Math.round(r.right - size - 6) })
  }, [])

  useEffect(() => {
    if (!canRecord) return
    const onIn = (e: FocusEvent) => { const el = e.target as Field; if (dictatable(el)) { setField(el); place(el) } }
    const onOut = () => window.setTimeout(() => { const a = document.activeElement as Field | null; if (!(a && dictatable(a)) && state !== 'recording') { setField(null); setPos(null) } }, 150)
    const onMove = () => place(target.current && state !== 'idle' ? target.current : (document.activeElement as Field | null) && dictatable(document.activeElement as Field) ? document.activeElement as Field : null)
    document.addEventListener('focusin', onIn); document.addEventListener('focusout', onOut)
    window.addEventListener('scroll', onMove, true); window.addEventListener('resize', onMove)
    return () => { document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut); window.removeEventListener('scroll', onMove, true); window.removeEventListener('resize', onMove) }
  }, [canRecord, place, state])
  useEffect(() => () => rec.current?.stream.getTracks().forEach(t => t.stop()), [])
  /* Modal dialogs live in the browser's top layer; a popover shown after them sits above, so the 🎤 is never hidden. */
  useEffect(() => {
    const el = box.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null
    if (!el?.showPopover) return
    try { if (el.matches(':popover-open')) el.hidePopover?.(); el.showPopover() } catch { /* not supported: plain fixed element */ }
  }, [field, pos !== null])

  async function send(blob: Blob) {
    const el = target.current
    setState('thinking')
    try {
      const fd = new FormData()
      fd.append('tenantId', tenantId); fd.append('mode', 'dictate'); fd.append('lang', language)
      fd.append('audio', new File([blob], 'voice.' + (blob.type.includes('mp4') ? 'mp4' : 'webm'), { type: blob.type || 'audio/webm' }))
      const { data, error } = await client.functions.invoke('voice-command', { body: fd })
      const text = !error && data && typeof (data as { text?: unknown }).text === 'string' ? (data as { text: string }).text : ''
      if (!text.trim()) { setHint(error ? (ua ? 'Голос зараз недоступний' : 'Hlas teď není dostupný') : (ua ? 'Не почула слів' : 'Neslyšela jsem slova')); return }
      if (el && el.isConnected) {
        const start = el.selectionStart ?? el.value.length, end = el.selectionEnd ?? el.value.length
        const r = insertWords(el.value, start, end, text, el.maxLength)
        el.focus(); setValue(el, r.value, r.cursor)
      }
    } catch { setHint(ua ? 'Голос зараз недоступний' : 'Hlas teď není dostupný') } finally { setState('idle'); window.setTimeout(() => setHint(''), 2500) }
  }

  async function toggle() {
    if (state === 'recording') { rec.current?.stop(); return }
    if (state !== 'idle' || !field) return
    target.current = field
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream); chunks.current = []
      r.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data) }
      r.onstop = () => { stream.getTracks().forEach(t => t.stop()); void send(new Blob(chunks.current, { type: r.mimeType || 'audio/webm' })) }
      rec.current = r; r.start(); setState('recording')
      window.setTimeout(() => { if (r.state === 'recording') r.stop() }, DICTATION_MAX_MS)
    } catch { setHint(ua ? 'Дозвольте мікрофон' : 'Povolte mikrofon'); window.setTimeout(() => setHint(''), 2500) }
  }

  if (!canRecord || !pos || (!field && state === 'idle')) return null
  const label = state === 'recording' ? (ua ? 'Зупинити й вставити' : 'Zastavit a vložit') : (ua ? 'Надиктувати голосом' : 'Nadiktovat hlasem')
  return <div className="dict" ref={box} popover="manual" style={{ top: pos.top, left: pos.left }}>
    <button type="button" className={'dict-btn ' + state} aria-label={label} title={label} disabled={state === 'thinking'}
      onPointerDown={e => e.preventDefault()} onClick={() => void toggle()}>{state === 'thinking' ? '…' : state === 'recording' ? '■' : '🎤'}</button>
    {hint && <span className="dict-hint" role="status">{hint}</span>}
  </div>
}
