/* UX-08: welcome modal — Рулетка invites to the 5-minute DEMO tour. «Пізніше» keeps the DEMO card on Home. */
import { useEffect, useRef } from 'react'
import assistant from '../../../references/renovation-ai-assistant-png.png'
import './demoOffer.css'

export function DemoOffer({ ua, onStart, onLater }: { ua: boolean; onStart: () => void; onLater: () => void }) {
  const L = (u: string, c: string) => (ua ? u : c)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) { try { d.showModal() } catch { d.setAttribute('open', '') } } }, [])
  return <dialog ref={ref} className="demo-offer" aria-labelledby="do-title" onCancel={e => { e.preventDefault(); onLater() }}>
    <img src={assistant} alt="" />
    <h2 id="do-title">{L('Привіт! Я Рулетка 👋', 'Ahoj! Jsem Metrinka 👋')}</h2>
    <p>{L('Покажу весь застосунок на ДЕМО-фірмі за 5 хвилин: кошторис і прибуток, бригаду, зарплати, фактури, Telegram. Ваші дані не зачіпаються — ДЕМО живе окремо.',
      'Za 5 minut vám ukážu celou aplikaci na DEMO firmě: rozpočet a zisk, partu, výplaty, faktury, Telegram. Vašich dat se to nedotkne — DEMO je zvlášť.')}</p>
    <div className="do-actions">
      <button type="button" className="home-btn primary" autoFocus onClick={onStart}>{L('Показати ДЕМО з Рулеткою', 'Ukázat DEMO s Metrinkou')}</button>
      <button type="button" className="home-btn" onClick={onLater}>{L('Пізніше', 'Později')}</button>
    </div>
    <small>{L('ДЕМО завжди можна відкрити з Головної — картка «ДЕМО-компанія».', 'DEMO můžete kdykoli otevřít z přehledu — karta «DEMO firma».')}</small>
  </dialog>
}
