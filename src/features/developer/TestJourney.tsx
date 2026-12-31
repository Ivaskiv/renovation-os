/* DEV-JOURNEY: «Тест від А до Я» — the developer goes the whole worker path with two own phones:
   this account = the owner, the second phone's Telegram = the worker. Each step uses the same writes as the screens
   (crew_add_member, crew_assignments, create_crew_invite) and is checked live against the data (every 4 s). */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { journeySteps, phoneOk, pickTestMember, type JourneyFacts, type StepId } from '../../domain/testJourney'
import { telegramInviteUrl } from '../../domain/messaging'
import './testJourney.css'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
type Member = { id: string; name: string; phone: string | null; telegram: boolean; created_at: string }
const BOT = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_TELEGRAM_BOT_USERNAME ?? '').replace(/^@/, '')
const rpc = (client: Client) => client.rpc.bind(client) as unknown as (f: string, a: Row) => Promise<{ data: unknown; error: unknown }>
const pragueToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' })
const hm = (iso: string) => new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }).format(new Date(iso))

export function TestJourney({ client, tenantId, ua, onOpen }: { client: Client; tenantId: string; ua: boolean; onOpen: (where: 'shifts' | 'finance') => void }) {
  const L = (u: string, c: string) => (ua ? u : c)
  const today = pragueToday()
  const [members, setMembers] = useState<Member[]>([])
  const [objects, setObjects] = useState<{ id: string; name: string }[]>([])
  const [picked, setPicked] = useState<string | null>(null)
  const [facts, setFacts] = useState<Omit<JourneyFacts, 'member' | 'inviteMade'>>({ assignedToday: null, openShift: null, hoursToday: null })
  const [invite, setInvite] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', phone: '' })
  const [object, setObject] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)

  const member = pickTestMember(members, picked)
  const load = useCallback(async () => {
    const [m, p] = await Promise.all([
      client.from('crew_members').select('id,name,phone,telegram_chat_id,active,is_demo,created_at').eq('tenant_id', tenantId),
      client.from('projects').select('id,name,is_demo,archived_at,estimate_status,work_status').eq('tenant_id', tenantId),
    ])
    const list = ((m.data ?? []) as Row[]).filter(r => r.active !== false && !r.is_demo).map(r => ({ id: String(r.id), name: String(r.name), phone: r.phone ? String(r.phone) : null, telegram: r.telegram_chat_id != null, created_at: String(r.created_at ?? '') }))
    setMembers(list)
    setObjects(((p.data ?? []) as Row[]).filter(r => !r.is_demo && !r.archived_at && (r.estimate_status === 'approved' || r.work_status === 'in_progress')).map(r => ({ id: String(r.id), name: String(r.name) })))
    const who = pickTestMember(list, picked)
    if (!who) { setFacts({ assignedToday: null, openShift: null, hoursToday: null }); return }
    const [a, s, w] = await Promise.all([
      client.from('crew_assignments').select('project_id,projects(name)').eq('tenant_id', tenantId).eq('member_id', who.id).eq('work_date', today),
      client.from('crew_shifts').select('started_at,ended_at,projects(name)').eq('tenant_id', tenantId).eq('member_id', who.id).is('ended_at', null),
      client.from('crew_worklogs').select('hours,source').eq('tenant_id', tenantId).eq('member_id', who.id).eq('work_date', today).eq('source', 'telegram'),
    ])
    const nameOf = (r: Row | undefined) => (r?.projects as { name?: string } | null)?.name ?? null
    const open = ((s.data ?? []) as Row[])[0]
    setFacts({
      assignedToday: nameOf(((a.data ?? []) as Row[])[0]),
      openShift: open ? { project: nameOf(open) ?? '', started: String(open.started_at) } : null,
      hoursToday: ((w.data ?? []) as Row[]).reduce((x, r) => x + Number(r.hours ?? 0), 0) || null,
    })
  }, [client, tenantId, picked, today])
  useEffect(() => { void load() }, [load, tick])
  useEffect(() => { const t = window.setInterval(() => setTick(n => n + 1), 4000); return () => window.clearInterval(t) }, [])

  const run = async (what: () => Promise<{ error: unknown }>, ok: string) => {
    setBusy(true); setMsg('')
    const r = await what().catch(e => ({ error: e }))
    setBusy(false); setMsg(r.error ? L('Не вдалося. Перевірте дані й спробуйте ще раз.', 'Nepodařilo se. Zkontrolujte údaje a zkuste to znovu.') : ok)
    setTick(n => n + 1)
  }
  const addWorker = () => run(async () => {
    const r = await rpc(client)('crew_add_member', { p_tenant_id: tenantId, p_fields: { name: form.name.trim(), phone: form.phone.trim(), trade: L('тест', 'test'), speed: 1 } })
    if (!r.error && r.data && typeof r.data === 'object') setPicked(String((r.data as Row).id))
    return r
  }, L('Працівника додано.', 'Pracovník přidán.'))
  const addPhone = () => member && run(async () => await client.from('crew_members').update({ phone: form.phone.trim() } as never).eq('id', member.id), L('Телефон збережено.', 'Telefon uložen.'))
  const schedule = () => member && run(async () => await client.from('crew_assignments').insert({ tenant_id: tenantId, member_id: member.id, project_id: object || objects[0]?.id, work_date: today } as never), L('Поставлено на сьогодні.', 'Naplánováno na dnes.'))
  const makeInvite = () => member && run(async () => { const r = await rpc(client)('create_crew_invite', { p_member_id: member.id }); if (!r.error && typeof r.data === 'string') setInvite(r.data); return r }, L('Запрошення створено.', 'Pozvánka vytvořena.'))

  const steps = journeySteps({ ...facts, member, inviteMade: !!invite })
  const link = invite ? telegramInviteUrl(BOT, invite) : null
  const T: Record<StepId, [string, string]> = {
    add: [L('Додати працівника з номером другого телефону', 'Přidat pracovníka s číslem druhého telefonu'), L('Бот впізнає працівника за телефоном (останні 9 цифр).', 'Bot pozná pracovníka podle telefonu (posledních 9 číslic).')],
    schedule: [L('Поставити його на сьогодні в графік', 'Naplánovat ho na dnes'), L('Лише на погоджений об’єкт. Без цього зміну не почати.', 'Jen na schválenou stavbu. Bez toho směnu nezačne.')],
    invite: [L('Створити запрошення в Telegram', 'Vytvořit pozvánku do Telegramu'), L('Відкрийте посилання на другому телефоні.', 'Otevřete odkaz na druhém telefonu.')],
    join: [L('На другому телефоні: Start → «📱 Поділитися номером»', 'Na druhém telefonu: Start → „📱 Sdílet číslo“'), L('Номер має збігтися з тим, що в профілі.', 'Číslo musí sedět s profilem.')],
    start: [L('На другому телефоні: «▶️ Почати зміну»', 'Na druhém telefonu: „▶️ Začít směnu“'), facts.openShift ? L(`Зміна йде з ${hm(facts.openShift.started)} — ${facts.openShift.project}.`, `Směna běží od ${hm(facts.openShift.started)} — ${facts.openShift.project}.`) : L('Тут з’явиться час початку.', 'Tady se objeví čas začátku.')],
    end: [L('На другому телефоні: «⏹ Завершити зміну»', 'Na druhém telefonu: „⏹ Ukončit směnu“'), facts.hoursToday ? L(`У табелі: ${facts.hoursToday} год.`, `V docházce: ${facts.hoursToday} h.`) : L('Мінімум 15 хв — тож у табель піде 0,25 год.', 'Minimum 15 min — do docházky půjde 0,25 h.')],
  }
  return <section className="tj" aria-labelledby="tj-title">
    <h2 id="tj-title">🧪 {L('Тест від А до Я: власник → працівник', 'Test od A do Z: majitel → pracovník')}</h2>
    <p className="tj-lead">{L('Цей акаунт — власник. Працівник — Telegram на другому телефоні. Кроки позначаються самі, щойно дія відбулася.', 'Tento účet je majitel. Pracovník je Telegram na druhém telefonu. Kroky se označí samy, jakmile akce proběhne.')}</p>
    {members.length > 0 && <label className="tj-pick">{L('Тестовий працівник', 'Testovací pracovník')}
      <select value={member?.id ?? ''} onChange={e => { setPicked(e.target.value); setInvite(null) }} translate="no">
        {members.map(m => <option key={m.id} value={m.id}>{m.name}{phoneOk(m.phone) ? ' · …' + (m.phone ?? '').replace(/\D/g, '').slice(-4) : ''}{m.telegram ? ' · Telegram ✓' : ''}</option>)}</select></label>}
    <ol className="tj-steps">
      {steps.map((s, i) => <li key={s.id} className={'tj-step' + (s.done ? ' done' : '') + (s.current ? ' now' : '')}>
        <span className="tj-mark" aria-hidden="true">{s.done ? '✓' : i + 1}</span>
        <div><b>{T[s.id][0]}</b>{s.where === 'phone' && <span className="tj-phone">📱 {L('другий телефон', 'druhý telefon')}</span>}<small>{T[s.id][1]}</small>
          {s.current && s.id === 'add' && <div className="tj-form">
            {!(member && !phoneOk(member.phone)) && <input placeholder={L('Ім’я, напр. Тест Працівник', 'Jméno, např. Test Pracovník')} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />}
            <input placeholder={L('Телефон другого Telegram', 'Telefon druhého Telegramu')} inputMode="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
            {member && !phoneOk(member.phone)
              ? <button type="button" className="home-btn primary" disabled={busy || !phoneOk(form.phone)} onClick={() => void addPhone()}>{L('Додати телефон: ', 'Přidat telefon: ') + member.name}</button>
              : <button type="button" className="home-btn primary" disabled={busy || !form.name.trim() || !phoneOk(form.phone)} onClick={() => void addWorker()}>{L('Додати працівника', 'Přidat pracovníka')}</button>}
          </div>}
          {s.current && s.id === 'schedule' && (objects.length ? <div className="tj-form">
            <select value={object || objects[0].id} onChange={e => setObject(e.target.value)} translate="no">{objects.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            <button type="button" className="home-btn primary" disabled={busy} onClick={() => void schedule()}>{L('Поставити на сьогодні', 'Naplánovat na dnes')}</button>
          </div> : <p className="tj-warn">{L('Немає погодженого об’єкта. Позначте кошторис погодженим на етапі «Надіслати».', 'Žádná schválená stavba. Označte rozpočet jako schválený v kroku „Odeslat“.')}</p>)}
          {s.done && s.id === 'schedule' && facts.assignedToday && <small translate="no">✓ {facts.assignedToday}</small>}
          {s.current && s.id === 'invite' && <div className="tj-form"><button type="button" className="home-btn primary" disabled={busy} onClick={() => void makeInvite()}>{L('Створити запрошення', 'Vytvořit pozvánku')}</button></div>}
          {invite && !link && s.id === 'invite' && <p className="tj-warn">{L('Бот не налаштовано: у Vercel бракує VITE_TELEGRAM_BOT_USERNAME.', 'Bot není nastaven: ve Vercelu chybí VITE_TELEGRAM_BOT_USERNAME.')}</p>}
          {link && s.id === 'invite' && <div className="tj-link"><code translate="no">{link}</code>
            <button type="button" className="home-btn" onClick={() => void navigator.clipboard?.writeText(link)}>{L('Копіювати', 'Kopírovat')}</button>
            <small>{L('Перешліть собі на другий телефон (наприклад, у «Збережені» Telegram) і відкрийте там.', 'Pošlete si ho na druhý telefon (např. do „Uložených“ v Telegramu) a otevřete tam.')}</small></div>}
        </div>
      </li>)}
    </ol>
    {msg && <p className="tj-msg" role="status">{msg}</p>}
    <div className="tj-actions">
      <button type="button" className="home-btn" onClick={() => onOpen('shifts')}>{L('Відкрити «Бригада → Графік»', 'Otevřít „Parta → Rozvrh“')}</button>
      <button type="button" className="home-btn" onClick={() => onOpen('finance')}>{L('Відкрити табель («Зарплати»)', 'Otevřít docházku („Výplaty“)')}</button>
    </div>
  </section>
}
