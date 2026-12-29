import { useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language } from '../../features/estimates'

/* ДЕМО: one button builds a whole demo company (object, crew, schedule, timesheet, invoices) to learn the platform.
   Demo is never counted anywhere; the owner deletes it at any time. */
type Props = {
  client: ReturnType<typeof createClient>; tenantId: string; today: string; language: Language
  demoId: string | null; demoMode: boolean; onOpen: (id: string) => void; onExit: () => void; onChanged: () => void; onTour: () => void
}

export function DemoCard({ client, tenantId, language, demoId, demoMode, onOpen, onExit, onChanged, onTour }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirm, setConfirm] = useState(false)

  async function remove() {
    setBusy(true); setError('')
    const { error: e } = await client.rpc('delete_demo_workspace' as never, { p_tenant_id: tenantId } as never)
    setBusy(false); setConfirm(false)
    if (e) { setError(L('Не вдалося видалити ДЕМО. Спробуйте ще раз.', 'DEMO se nepodařilo smazat. Zkuste to znovu.')); return }
    onChanged()
  }

  return <section className="home-panel home-demo" aria-labelledby="home-demo-title">
    <div className="home-panel-head"><h2 id="home-demo-title">{L('ДЕМО-компанія', 'DEMO firma')}</h2></div>
    {!demoId ? <>
      <p className="home-demo-text">{L('Помічниця створить ДЕМО-компанію (об’єкт, 3 працівники, графік, табель, фактури) і за 5 хвилин проведе всіма розділами. ДЕМО ніде не рахується.',
        'Asistentka vytvoří DEMO firmu (stavba, 3 pracovníci, rozvrh, docházka, faktury) a za 5 minut vás provede všemi sekcemi. DEMO se nikde nepočítá.')}</p>
      <button type="button" className="home-btn primary" disabled={busy} onClick={onTour}>{L('Показати на ДЕМО — з помічницею', 'Ukázat na DEMO — s asistentkou')}</button>
    </> : <>
      <p className="home-demo-text">{demoMode ? L('Ви в ДЕМО-режимі: тут лише ДЕМО-дані. Змінюйте що завгодно — ваша справжня робота окремо.', 'Jste v DEMO režimu: jen DEMO data. Měňte cokoli — vaše skutečná práce je zvlášť.') : L('ДЕМО-компанія живе окремо: у ваших об’єктах, графіку, фактурах і звітах її немає. Відкрийте, щоб подивитися.', 'DEMO firma je zvlášť: ve vašich stavbách, rozvrhu, fakturách a výkazech není. Otevřete ji pro prohlídku.')}</p>
      <div className="home-demo-actions">
        {demoMode ? <button type="button" className="home-btn primary" disabled={busy} onClick={onExit}>{L('Вийти з ДЕМО', 'Opustit DEMO')}</button>
          : <button type="button" className="home-btn primary" disabled={busy} onClick={() => onOpen(demoId)}>{L('Відкрити ДЕМО', 'Otevřít DEMO')}</button>}
        <button type="button" className="home-btn" disabled={busy} onClick={onTour}>{L('Пройти тур', 'Prohlídka')}</button>
        {!confirm ? <button type="button" className="home-btn" disabled={busy} onClick={() => setConfirm(true)}>{L('Видалити ДЕМО', 'Smazat DEMO')}</button>
          : <button type="button" className="home-btn danger" disabled={busy} onClick={() => void remove()}>{busy ? L('Видаляємо…', 'Mažeme…') : L('Так, видалити все ДЕМО', 'Ano, smazat celé DEMO')}</button>}
      </div>
    </>}
    {error && <p className="home-demo-error" role="alert">{error}</p>}
  </section>
}
