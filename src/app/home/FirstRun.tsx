/* UX-07: first visit — Рулетка asks three short questions and the app is filled with the owner's own data.
   Rules: src/domain/firstRun.ts. Writes go through the same paths as the screens (projects insert, crew_add_member). */
import { useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { MAX_FIRST_PEOPLE, peopleFields, type FirstPerson } from '../../domain/firstRun'
import { TelegramLink } from '../../features/account/TelegramLink'
import assistant from '../../../references/renovation-ai-assistant-png.png'
import './firstRun.css'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; ua: boolean; onDone: (projectId: string | null) => void; onDemo: () => void }

export function FirstRun({ client, tenantId, ua, onDone, onDemo }: Props) {
  const L = (u: string, c: string) => (ua ? u : c)
  const [step, setStep] = useState(1), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const [name, setName] = useState(''), [customer, setCustomer] = useState(''), [projectId, setProjectId] = useState<string | null>(null)
  const [people, setPeople] = useState<FirstPerson[]>([{ name: '', rate: '' }]), [added, setAdded] = useState(0)

  async function createObject() {
    if (!name.trim()) return
    setBusy(true); setMsg('')
    const table = client.from('projects') as unknown as { insert: (r: Record<string, unknown>) => { select: (c: string) => { single: () => Promise<{ data: { id?: string } | null; error: unknown }> } } }
    const { data, error } = await table.insert({ tenant_id: tenantId, name: name.trim().slice(0, 160), customer_name: customer.trim() || null }).select('id').single()
    setBusy(false)
    if (error || !data?.id) { setMsg(L('Не вдалося створити. Спробуйте ще раз.', 'Nepodařilo se vytvořit. Zkuste to znovu.')); return }
    setProjectId(data.id); setStep(2)
  }
  async function addPeople() {
    const { fields, bad } = peopleFields(people)
    if (bad.length) { setMsg(L('Ставка — число від 1 до 10 000 Kč за годину.', 'Sazba — číslo od 1 do 10 000 Kč za hodinu.')); return }
    setBusy(true); setMsg('')
    let ok = 0
    for (const f of fields) {
      const { error } = await (client.rpc.bind(client) as unknown as (fn: string, a: Record<string, unknown>) => Promise<{ error: unknown }>)('crew_add_member', { p_tenant_id: tenantId, p_fields: { ...f, speed: 1 } })
      if (!error) ok++
    }
    setBusy(false); setAdded(ok)
    if (ok < fields.length) { setMsg(L(`Додано ${ok} з ${fields.length}. Решту можна додати в «Бригада».`, `Přidáno ${ok} z ${fields.length}. Zbytek přidáte v sekci «Parta».`)) }
    setStep(3)
  }
  const setPerson = (i: number, patch: Partial<FirstPerson>) => setPeople(p => p.map((x, k) => k === i ? { ...x, ...patch } : x))

  return <section className="first-run home-panel" aria-labelledby="fr-title">
    <div className="fr-head"><img src={assistant} alt="" /><div><small>{L(`Крок ${step} з 3`, `Krok ${step} ze 3`)}</small>
      <h2 id="fr-title">{step === 1 ? L('Привіт! Я Рулетка. Почнемо з вашого першого об’єкта', 'Ahoj! Jsem Metrinka. Začneme vaší první stavbou')
        : step === 2 ? L('Хто працює з вами?', 'Kdo s vámi pracuje?') : L('Майже готово 🎉', 'Skoro hotovo 🎉')}</h2></div>
      <button type="button" className="fr-skip" onClick={() => onDone(projectId)}>{L('Пропустити', 'Přeskočit')}</button></div>
    <div className="fr-dots" aria-hidden="true">{[1, 2, 3].map(n => <i key={n} className={n <= step ? 'on' : ''} />)}</div>

    {step === 1 && <form className="fr-body" onSubmit={e => { e.preventDefault(); void createObject() }}>
      <label>{L('Як назвемо об’єкт?', 'Jak stavbu pojmenujeme?')}<input value={name} onChange={e => setName(e.target.value)} maxLength={160} autoFocus placeholder={L('Напр. Квартира Прага 9', 'Např. Byt Praha 9')} /></label>
      <label>{L('Замовник (можна пізніше)', 'Zákazník (lze později)')}<input value={customer} onChange={e => setCustomer(e.target.value)} maxLength={200} placeholder={L('Ім’я або фірма', 'Jméno nebo firma')} /></label>
      <button type="submit" className="home-btn primary" disabled={busy || !name.trim()}>{busy ? L('Створюю…', 'Vytvářím…') : L('Далі →', 'Dál →')}</button>
    </form>}

    {step === 2 && <form className="fr-body" onSubmit={e => { e.preventDefault(); void addPeople() }}>
      <p>{L('Імена й ставка за годину — і я рахуватиму зарплати та прибуток. Можна пропустити й додати пізніше.', 'Jména a hodinová sazba — a já spočítám výplaty i zisk. Můžete přeskočit a doplnit později.')}</p>
      {people.map((p, i) => <div className="fr-person" key={i}>
        <input value={p.name} onChange={e => setPerson(i, { name: e.target.value })} maxLength={120} placeholder={L('Ім’я', 'Jméno')} aria-label={L('Ім’я', 'Jméno')} />
        <input value={p.rate} onChange={e => setPerson(i, { rate: e.target.value })} inputMode="decimal" placeholder={L('Kč/год', 'Kč/h')} aria-label={L('Ставка, Kč за годину', 'Sazba, Kč za hodinu')} data-no-voice />
      </div>)}
      {people.length < MAX_FIRST_PEOPLE && <button type="button" className="fr-link" onClick={() => setPeople(p => [...p, { name: '', rate: '' }])}>＋ {L('Ще людина', 'Další člověk')}</button>}
      <div className="fr-actions"><button type="button" className="home-btn" onClick={() => setStep(3)}>{L('Пізніше', 'Později')}</button>
        <button type="submit" className="home-btn primary" disabled={busy || !people.some(p => p.name.trim())}>{busy ? L('Додаю…', 'Přidávám…') : L('Додати й далі →', 'Přidat a dál →')}</button></div>
    </form>}

    {step === 3 && <div className="fr-body">
      <p>{added ? L(`Об’єкт створено, у бригаді ${added}. `, `Stavba vytvořena, v partě ${added}. `) : L('Об’єкт створено. ', 'Stavba vytvořena. ')}
        {L('Підключіть Telegram — і я щоранку писатиму, що важливо, а бригада бачитиме свій графік.', 'Připojte Telegram — každé ráno napíšu, co je důležité, a parta uvidí svůj rozvrh.')}</p>
      <TelegramLink client={client} tenantId={tenantId} />
      <div className="fr-actions"><button type="button" className="home-btn" onClick={onDemo}>{L('Подивитися ДЕМО з Рулеткою', 'Ukázat DEMO s Metrinkou')}</button>
        <button type="button" className="home-btn primary" onClick={() => onDone(projectId)}>{L('Відкрити кошторис →', 'Otevřít rozpočet →')}</button></div>
    </div>}
    {msg && <p className="fr-msg" role="alert">{msg}</p>}
  </section>
}
