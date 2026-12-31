/* UX-08: welcome modal — Рулетка invites to the 5-minute DEMO tour. «Пізніше» keeps the DEMO card on Home. */
import { useEffect, useRef, useState } from 'react'
import assistant from '../../../references/renovation-ai-assistant-png.png'
import './demoOffer.css'

export function DemoOffer({ ua, onStart, onLater }: { ua: boolean; onStart: () => void; onLater: (forever: boolean) => void }) {
  const [never, setNever] = useState(false)
  const L = (u: string, c: string) => (ua ? u : c)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) { try { d.showModal() } catch { d.setAttribute('open', '') } } }, [])
  return <dialog ref={ref} className="demo-offer" aria-labelledby="do-title" onCancel={e => { e.preventDefault(); onLater(never) }}>
    {/* UX-10: a close button where people look for it — top right; same as «Пізніше» (keeps the checkbox choice). */}
    <button type="button" className="modal-close do-close" aria-label={L('Закрити', 'Zavřít')} onClick={() => onLater(never)}><span aria-hidden="true">×</span></button>
    <img src={assistant} alt="" />
    <h2 id="do-title">{L('Привіт! Я Рулетка 👋', 'Ahoj! Jsem Metrinka 👋')}</h2>
    <p>{L('Покажу весь застосунок на ДЕМО-фірмі за 5 хвилин: кошторис і прибуток, бригаду, зарплати, фактури, Telegram. Ваші дані не зачіпаються — ДЕМО живе окремо.',
      'Za 5 minut vám ukážu celou aplikaci na DEMO firmě: rozpočet a zisk, partu, výplaty, faktury, Telegram. Vašich dat se to nedotkne — DEMO je zvlášť.')}</p>
    <div className="do-actions">
      <button type="button" className="home-btn primary" autoFocus onClick={onStart}>{L('Показати ДЕМО з Рулеткою', 'Ukázat DEMO s Metrinkou')}</button>
      <button type="button" className="home-btn" onClick={() => onLater(never)}>{L('Пізніше', 'Později')}</button>
    </div>
    <label className="do-never"><input type="checkbox" checked={never} onChange={e => setNever(e.target.checked)} />{L('Більше не показувати', 'Už nezobrazovat')}</label>
    <small>{L('ДЕМО і тур завжди під рукою: «Сьогодні» → картка «ДЕМО-компанія» угорі, або кружечок профілю вгорі праворуч → «ДЕМО і тур».',
      'DEMO a prohlídka jsou vždy po ruce: „Dnes“ → karta „DEMO firma“ nahoře, nebo kolečko profilu vpravo nahoře → „DEMO a prohlídka“.')}</small>
  </dialog>
}
