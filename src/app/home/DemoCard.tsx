import { useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language } from '../../features/estimates'
import { demoPayload } from '../../domain/demoWorkspace'

/* ДЕМО: one button builds a whole demo company (object, crew, schedule, timesheet, invoices) to learn the platform.
   Demo is never counted anywhere; the owner deletes it at any time. */
type Props = {
  client: ReturnType<typeof createClient>; tenantId: string; today: string; language: Language
  demoId: string | null; onOpen: (id: string) => void; onChanged: () => void
}

export function DemoCard({ client, tenantId, today, language, demoId, onOpen, onChanged }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirm, setConfirm] = useState(false)

  async function create() {
    setBusy(true); setError('')
    const { data, error: e } = await client.rpc('create_demo_workspace' as never, { p_tenant_id: tenantId, p_payload: demoPayload(today) } as never)
    setBusy(false)
    if (e || !data) { setError(L('Не вдалося створити ДЕМО. Спробуйте ще раз.', 'DEMO se nepodařilo vytvořit. Zkuste to znovu.')); return }
    onChanged(); onOpen(String(data))
  }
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
      <p className="home-demo-text">{L('Готовий об’єкт із кошторисом, 3 працівниками, графіком, табелем і фактурами. Ніде не рахується: ні в грошах, ні в зарплаті, ні в тарифі.',
        'Hotová stavba s rozpočtem, 3 pracovníky, rozvrhem, docházkou a fakturami. Nikde se nepočítá: ani v penězích, ani ve mzdách, ani v tarifu.')}</p>
      <button type="button" className="home-btn primary" disabled={busy} onClick={() => void create()}>{busy ? L('Створюємо…', 'Vytváříme…') : L('Показати на ДЕМО', 'Ukázat na DEMO')}</button>
    </> : <>
      <p className="home-demo-text">{L('Позначено «ДЕМО ·». Можна змінювати як завгодно, у підсумки не потрапляє.', 'Označeno «ДЕМО ·». Můžete měnit cokoli, do součtů se nepočítá.')}</p>
      <div className="home-demo-actions">
        <button type="button" className="home-btn primary" disabled={busy} onClick={() => onOpen(demoId)}>{L('Відкрити ДЕМО', 'Otevřít DEMO')}</button>
        {!confirm ? <button type="button" className="home-btn" disabled={busy} onClick={() => setConfirm(true)}>{L('Видалити ДЕМО', 'Smazat DEMO')}</button>
          : <button type="button" className="home-btn danger" disabled={busy} onClick={() => void remove()}>{busy ? L('Видаляємо…', 'Mažeme…') : L('Так, видалити все ДЕМО', 'Ano, smazat celé DEMO')}</button>}
      </div>
    </>}
    {error && <p className="home-demo-error" role="alert">{error}</p>}
  </section>
}
