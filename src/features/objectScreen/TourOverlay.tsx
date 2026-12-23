import { useT } from '../../shared/i18n/useT'
import { useLayoutEffect, useRef } from 'react'
import { TOURS } from '../../domain/objectScreen'

export function TourOverlay({ language, tour, setTour, onDone }: { language: 'ua' | 'cz'; tour: { id: string; i: number; fresh: boolean }; setTour: (value: { id: string; i: number; fresh: boolean } | null) => void; onDone: () => void }) {
  const t = useT(language)
  const tu = TOURS.find(x => x.id === tour.id)!, st = tu.steps[tour.i], last = tour.i === tu.steps.length - 1
  const spot = useRef<HTMLDivElement>(null), pop = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const position = () => {
      const sp = spot.current, pp = pop.current; if (!sp || !pp) return
      const el = document.querySelector(st.sel) ?? (st.alt ? document.querySelector(st.alt) : null)
      if (!el) { sp.style.display = 'none'; pp.style.left = '50%'; pp.style.top = '35%'; pp.style.transform = 'translateX(-50%)'; return }
      const r = el.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight
      sp.style.display = 'block'; sp.style.left = (r.left - 6) + 'px'; sp.style.top = (r.top - 6) + 'px'; sp.style.width = (r.width + 12) + 'px'; sp.style.height = (r.height + 12) + 'px'
      const ph = pp.offsetHeight, pw = pp.offsetWidth; let top = r.bottom + 14; if (top + ph > vh - 8) top = r.top - ph - 14; if (top < 8) top = Math.max(8, vh - ph - 16)
      pp.style.transform = 'none'; pp.style.top = top + 'px'; pp.style.left = Math.min(Math.max(8, r.left), Math.max(8, vw - pw - 8)) + 'px'
    }
    if (tour.fresh) { const el = document.querySelector(st.sel) ?? (st.alt ? document.querySelector(st.alt) : null); el?.scrollIntoView({ block: 'center' }) }
    position(); pop.current?.querySelector<HTMLElement>('.btn.primary')?.focus()
    window.addEventListener('resize', position); window.addEventListener('scroll', position, { passive: true })
    return () => { window.removeEventListener('resize', position); window.removeEventListener('scroll', position) }
  }, [tour, st, language])
  return <><div className="tspot" ref={spot}></div><div className="tpop" ref={pop} role="dialog" aria-label={t('Підказка: ') + t(tu.t)}><small>{t(tu.t)}{t(' · крок ' + (tour.i + 1) + ' з ' + tu.steps.length)}</small><b>{t(st.t)}</b><p>{t(st.d)}</p>
    <div className="trow2"><button className="btn sm" type="button" disabled={!tour.i} onClick={() => setTour({ ...tour, i: tour.i - 1, fresh: true })}>{t("Назад")}</button><button className="btn primary sm" type="button" onClick={() => { if (last) { setTour(null); onDone() } else setTour({ ...tour, i: tour.i + 1, fresh: true }) }}>{t(last ? 'Готово' : 'Далі')}</button><button className="btn link" type="button" onClick={() => setTour(null)}>{t("Закрити")}</button></div></div></>
}
