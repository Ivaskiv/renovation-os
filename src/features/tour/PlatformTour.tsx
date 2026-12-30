/* The assistant's comic-style tour of the whole platform on the ДЕМО company.
   Each step navigates (sidebar section or the ДЕМО object at a stage), points at an element and speaks in a bubble.
   Steps and texts: src/domain/platformTour.ts. Progress is kept per company, so the tour resumes where it stopped. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import assistant from '../../../references/renovation-ai-assistant-png.png'
import { NARROW_TOUR, TOUR, clampStep, readMs, type TourSection } from '../../domain/platformTour'
import './tour.css'

type Props = {
  language: 'ua' | 'cz'; step: number; setStep: (n: number) => void; onClose: (done: boolean) => void
  demoId: string | null; ensureDemo: () => Promise<string | null>
  navigate: (s: TourSection) => void; openObject: (id: string) => void
  onPreview?: (role: 'worker' | 'customer') => void
}
export const OBJECT_VIEW_EVENT = 'renovation:object-view'
const MADE = [['об’єкт і кошторис', 'stavba a rozpočet'], ['3 працівники', '3 pracovníci'], ['графік на 5 тижнів', 'rozvrh na 5 týdnů'], ['табель годин', 'docházka'], ['2 фактури', '2 faktury']] as const

export function PlatformTour({ language, step, setStep, onClose, demoId, ensureDemo, navigate, openObject, onPreview }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const s = TOUR[clampStep(step)], last = step === TOUR.length - 1
  const [demo, setDemo] = useState(demoId), [making, setMaking] = useState(0), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0)
  const spot = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null)
  /* phones / Telegram: fold the bubble into a chip once it has been read; a tap on the chip opens it again (and keeps it open) */
  const [folded, setFolded] = useState(false), [pinned, setPinned] = useState(false)
  /* while the tour runs, the assistant's own round button steps aside: one assistant on screen, not two */
  useEffect(() => { document.documentElement.classList.add('tour-on'); return () => document.documentElement.classList.remove('tour-on') }, [])

  /* 1) go where the step is */
  useEffect(() => {
    let live = true
    void (async () => {
      let id = demo
      if (s.needsDemo && !id) {
        setMaking(1)
        id = await ensureDemo()
        if (!live) return
        if (!id) { setFailed(true); setMaking(0); return }
        setDemo(id)
        for (let i = 2; i <= MADE.length + 1; i++) { await new Promise(r => setTimeout(r, 450)); if (!live) return; setMaking(i) }
      }
      if ('section' in s.go) navigate(s.go.section)
      else if (id) { openObject(id); const view = s.go.demoObject; setTimeout(() => window.dispatchEvent(new CustomEvent(OBJECT_VIEW_EVENT, { detail: view })), 350) }
    })()
    return () => { live = false }
  }, [step, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  /* 2) point at the element once it is on the page (the page may still be loading) */
  useLayoutEffect(() => {
    let tries = 0, timer = 0
    const place = () => {
      const sp = spot.current, c = card.current; if (!sp || !c) return
      const el = s.at.map(q => document.querySelector<HTMLElement>(q)).find(e => e && e.getClientRects().length > 0 && e.offsetWidth > 0) // hidden (e.g. the phone drawer) → not found
      const vw = window.innerWidth, vh = window.innerHeight, narrow = vw < 700
      if (!el) { sp.style.display = 'none'; c.dataset.place = 'center'; return }
      const r = el.getBoundingClientRect()
      if (r.bottom < 0 || r.top > vh) { el.scrollIntoView({ block: 'center' }); return }
      sp.style.display = 'block'
      Object.assign(sp.style, { left: r.left - 8 + 'px', top: r.top - 8 + 'px', width: r.width + 16 + 'px', height: Math.min(r.height + 16, vh * 0.7) + 'px' })
      if (narrow) { c.dataset.place = 'bottom'; return }
      c.dataset.place = 'free'
      const ch = c.offsetHeight, cw = c.offsetWidth
      const below = r.top + Math.min(r.height, vh * 0.7) + 24
      const top = below + ch < vh - 12 ? below : Math.max(12, r.top - ch - 24)
      Object.assign(c.style, { top: top + 'px', left: Math.min(Math.max(12, r.left), vw - cw - 12) + 'px' })
    }
    const tick = () => { place(); if (++tries < 12) timer = window.setTimeout(tick, 250) }
    tick()
    window.addEventListener('resize', place); window.addEventListener('scroll', place, { passive: true })
    return () => { window.clearTimeout(timer); window.removeEventListener('resize', place); window.removeEventListener('scroll', place) }
  }, [step, making, language]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { card.current?.querySelector<HTMLButtonElement>('.tr-next')?.focus() }, [step, making])
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(false) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])

  const busy = making > 0 && making <= MADE.length
  useEffect(() => { setFolded(false); setPinned(false) }, [step])
  useEffect(() => {
    if (busy || failed || pinned || folded || window.innerWidth >= NARROW_TOUR) return
    const t = window.setTimeout(() => setFolded(true), readMs(s.say[ua ? 0 : 1]))
    return () => window.clearTimeout(t)
  }, [step, busy, failed, pinned, folded, ua]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = () => { setFolded(false); setPinned(true) }
  return <div className={folded ? 'tr-layer folded' : 'tr-layer'} aria-live="polite">
    <div className="tr-spot" ref={spot} />
    {folded && <div className="tr-chip" role="group" aria-label={L('Тур платформою', 'Prohlídka platformy')}>
      <button type="button" className="tr-chip-open" onClick={open} aria-label={L('Показати підказку', 'Zobrazit nápovědu')}>
        <img src={assistant} alt="" /><span>{step + 1} / {TOUR.length}</span></button>
      {step > 0 && <button type="button" onClick={() => setStep(step - 1)} aria-label={L('Назад', 'Zpět')}>←</button>}
      <button type="button" className="tr-next" onClick={() => last ? onClose(true) : setStep(step + 1)}>{last ? L('Готово 🎉', 'Hotovo 🎉') : L('Далі →', 'Dál →')}</button>
    </div>}
    <div className={'tr-card mood-' + (s.mood ?? 'point')} ref={card} data-place="center" hidden={folded} role="dialog" aria-label={L('Тур платформою', 'Prohlídka platformy')}>
      <img className="tr-avatar" src={assistant} alt="" />
      <div className="tr-bubble">
        <small className="tr-count">{L('крок', 'krok')} {step + 1} / {TOUR.length}</small>
        {failed ? <p>{L('Не вдалося створити ДЕМО. Перевірте інтернет і спробуйте ще раз.', 'DEMO se nepodařilo vytvořit. Zkontrolujte připojení a zkuste to znovu.')}</p>
          : busy ? <><p><b>{L('Створюю ДЕМО-компанію…', 'Vytvářím DEMO firmu…')}</b></p><ul className="tr-made">{MADE.map((m, i) => <li key={m[0]} className={making > i + 1 ? 'ok' : making === i + 1 ? 'now' : ''}>{making > i + 1 ? '✓' : '…'} {ua ? m[0] : m[1]}</li>)}</ul></>
          : <p>{s.say[ua ? 0 : 1]}</p>}
        {s.preview && onPreview && <button type="button" className="tr-preview" onClick={() => onPreview(s.preview!)}>{s.preview === 'worker' ? L('👁 Подивитися очима працівника', '👁 Podívat se očima pracovníka') : L('👁 Подивитися очима замовника', '👁 Podívat se očima zákazníka')}</button>}
        <div className="tr-dots" aria-hidden="true">{TOUR.map((_, i) => <span key={i} className={i === step ? 'on' : i < step ? 'past' : ''} />)}</div>
        <div className="tr-actions">
          <button type="button" className="tr-fold" onClick={() => { setFolded(true); setPinned(true) }}>{L('Згорнути', 'Sbalit')}</button>
          <button type="button" className="tr-skip" onClick={() => onClose(last)}>{last ? L('Закрити', 'Zavřít') : L('Пропустити тур', 'Přeskočit')}</button>
          <span>
            {step > 0 && <button type="button" disabled={busy} onClick={() => setStep(step - 1)}>{L('Назад', 'Zpět')}</button>}
            {failed ? <button type="button" className="tr-next" onClick={() => { setFailed(false); setMaking(0); setAttempt(a => a + 1) }}>{L('Ще раз', 'Znovu')}</button>
              : <button type="button" className="tr-next" disabled={busy} onClick={() => last ? onClose(true) : setStep(step + 1)}>{last ? L('Готово 🎉', 'Hotovo 🎉') : step === 0 ? L('Поїхали!', 'Jdeme na to!') : L('Далі →', 'Dál →')}</button>}
          </span>
        </div>
      </div>
    </div>
  </div>
}
