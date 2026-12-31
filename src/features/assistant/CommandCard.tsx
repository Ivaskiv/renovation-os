/* SAY-01: the card Рулетка shows before doing anything — the owner checks/edits the fields and confirms.
   Writes use the same paths as the screens: projects insert (RLS) and crew_add_member. */
import { useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { workerFields, type Command } from '../../domain/ruletkaCommand'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; ua: boolean; command: Command; onDone: (text: string, projectId?: string) => void; onCancel: () => void }

export function CommandCard({ client, tenantId, ua, command, onDone, onCancel }: Props) {
  const L = (u: string, c: string) => (ua ? u : c)
  const [c, setC] = useState<Command>(command), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const set = (k: string, v: string) => setC(x => ({ ...x, [k]: v }) as Command)
  const field = (k: string, label: string, value: string, extra: { inputMode?: 'decimal' | 'tel' } = {}) =>
    <label key={k}>{label}<input value={value} onChange={e => set(k, e.target.value)} {...extra} /></label>

  async function confirm() {
    setBusy(true); setMsg('')
    try {
      if (c.kind === 'project') {
        if (!c.name.trim()) { setMsg(L('Вкажіть назву.', 'Zadejte název.')); return }
        const table = client.from('projects') as unknown as { insert: (r: Record<string, unknown>) => { select: (s: string) => { single: () => Promise<{ data: { id?: string } | null; error: unknown }> } } }
        const { data, error } = await table.insert({ tenant_id: tenantId, name: c.name.trim(), customer_name: c.customer.trim() || null }).select('id').single()
        if (error || !data?.id) { setMsg(L('Не вдалося створити. Спробуйте ще раз.', 'Nepodařilo se vytvořit. Zkuste to znovu.')); return }
        onDone(L(`Готово ✅ Створила об’єкт «${c.name.trim()}».${c.address ? ' Адресу допишіть у «Відомостях про об’єкт».' : ''}`, `Hotovo ✅ Vytvořila jsem stavbu „${c.name.trim()}“.${c.address ? ' Adresu doplňte v údajích o stavbě.' : ''}`), data.id)
      } else {
        const fields = workerFields(c)
        if (!fields) { setMsg(L('Перевірте ім’я та ставку (до 10 000 Kč/год).', 'Zkontrolujte jméno a sazbu (do 10 000 Kč/h).')); return }
        const { error } = await (client.rpc.bind(client) as unknown as (f: string, a: Record<string, unknown>) => Promise<{ error: unknown }>)('crew_add_member', { p_tenant_id: tenantId, p_fields: fields })
        if (error) { setMsg(L('Не вдалося зберегти. Спробуйте ще раз.', 'Uložení se nezdařilo. Zkuste to znovu.')); return }
        onDone(L(`Готово ✅ ${c.name.trim()} у бригаді. Форму роботи (OSVČ, DPP…) виберіть у «Бригада → Зарплати».`, `Hotovo ✅ ${c.name.trim()} je v partě. Formu spolupráce vyberte v «Parta → Výplaty».`))
      }
    } finally { setBusy(false) }
  }

  return <form className="as-card" onSubmit={e => { e.preventDefault(); void confirm() }}>
    <b>{c.kind === 'project' ? L('Створити об’єкт?', 'Vytvořit stavbu?') : L('Додати в бригаду?', 'Přidat do party?')}</b>
    {c.kind === 'project' ? [field('name', L('Назва', 'Název'), c.name), field('customer', L('Замовник', 'Zákazník'), c.customer)]
      : [field('name', L('Ім’я', 'Jméno'), c.name), field('trade', L('Спеціальність', 'Profese'), c.trade), field('rate', L('Ставка, Kč/год', 'Sazba, Kč/h'), c.rate, { inputMode: 'decimal' }), field('phone', L('Телефон', 'Telefon'), c.phone, { inputMode: 'tel' })]}
    {msg && <p className="as-error" role="alert">{msg}</p>}
    <div className="as-card-actions"><button type="button" onClick={onCancel} disabled={busy}>{L('Скасувати', 'Zrušit')}</button>
      <button type="submit" className="primary" disabled={busy}>{busy ? L('Зберігаю…', 'Ukládám…') : c.kind === 'project' ? L('Створити', 'Vytvořit') : L('Додати', 'Přidat')}</button></div>
  </form>
}
