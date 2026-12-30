/* Sidebar «Агент розвитку»: the company as a whole. Money to act on today, which kinds of work earn or lose and what
   to raise the price to, who to ask for a review (WhatsApp / SMS / e-mail), and ready texts for new orders.
   Rules: src/domain/growth.ts. Reads only; nothing is sent without the owner pressing a button. */
import { useEffect, useMemo, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { leadPost, LEAD_PLACES, moneySignals, reviewCandidates, reviewMessage, TARGET_PCT, workAdvice, workKinds, type Crew, type GrowthObject } from '../../domain/growth'
import { crewAverage, type ProfitWorker } from '../../domain/workProfit'
import { toScreenModel } from '../../domain/objectScreenAdapter'
import { crowns } from '../../domain/portfolio'
import { validWorkingEstimate } from '../estimates/utils/estimate'
import type { PayKind } from '../../domain/payroll'
import { getDemoMode } from '../../app/demoMode'
import '../invoices/invoices.css'
import './growth.css'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; language: 'ua' | 'cz'; onOpenProject: (id: string) => void; onNav: (section: 'invoices' | 'handover' | 'projects') => void }
type Row = Record<string, unknown>
type Data = { objects: GrowthObject[]; norms: Record<string, number>; crew: Crew; invoices: { projectId: string; projectName: string; amountCents: number; status: string; dueOn: string }[]; company: { name: string; city: string; phone: string }; trades: { cz: string; ua: string }[] }
const str = (v: unknown) => typeof v === 'string' ? v : ''
async function rows(q: PromiseLike<{ data: unknown; error: unknown }>) { const r = await q; if (r.error) throw r.error; return (r.data ?? []) as Row[] }
const read = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

async function load(client: Client, tenantId: string): Promise<Data> {
  const from = (t: string) => client.from(t)
  const [projects, estimates, norms, members, invoices, handovers, company, trades, tenant] = await Promise.all([
    rows(from('projects').select('id,name,customer_name,customer_contact,work_status,estimate_status,estimate_sent_at').eq('tenant_id', tenantId)),
    rows(from('project_working_estimates').select('project_id,document').eq('tenant_id', tenantId)),
    rows(from('work_norms').select('key,per_day').eq('tenant_id', tenantId)).catch(() => [] as Row[]),
    rows(from('crew_members').select('id,name,hourly_rate_cents,speed,engagement,active,is_demo').eq('tenant_id', tenantId)),
    rows(from('project_invoices').select('project_id,amount_cents,status,due_on').eq('tenant_id', tenantId)),
    rows(from('project_handovers').select('project_id,kind,status').eq('tenant_id', tenantId)).catch(() => [] as Row[]),
    rows(from('tenant_company_profiles').select('legal_name,city,phone').eq('tenant_id', tenantId)).catch(() => [] as Row[]),
    rows(from('tenant_specializations').select('name_cs,name_uk,status').eq('tenant_id', tenantId)).catch(() => [] as Row[]),
    rows(from('tenants').select('name').eq('id', tenantId)).catch(() => [] as Row[]),
  ])
  const docs = new Map(estimates.map(e => [str(e.project_id), e.document]))
  const accepted = new Set(handovers.filter(h => h.kind === 'final' && h.status === 'signed').map(h => str(h.project_id)))
  const names = new Map(projects.map(p => [str(p.id), str(p.name)]))
  const workers: ProfitWorker[] = members.filter(m => m.active !== false && !!m.is_demo === getDemoMode()).map(m => ({ id: str(m.id), name: str(m.name), rateKc: m.hourly_rate_cents ? Number(m.hourly_rate_cents) / 100 : null, speed: Number(m.speed ?? 1) || 1, kind: (str(m.engagement) || 'unset') as PayKind }))
  return {
    objects: projects.map(p => {
      const doc = docs.get(str(p.id))
      const groups = validWorkingEstimate(doc) ? (() => { try { return toScreenModel(doc, { id: str(p.id), name: str(p.name), customer_name: str(p.customer_name) }, null).state.groups } catch { return [] } })() : []
      return { id: str(p.id), name: str(p.name), customer: str(p.customer_name), contact: str(p.customer_contact), workStatus: str(p.work_status), estimateStatus: str(p.estimate_status), sentAt: str(p.estimate_sent_at) || null,
        rows: groups.flatMap(g => g.rows.map(r => ({ id: r.id, group: g.name, name: r.name, qty: r.qty, unit: r.unit, price: r.price }))), accepted: accepted.has(str(p.id)) }
    }),
    norms: Object.fromEntries(norms.map(r => [str(r.key), Number(r.per_day)])),
    crew: crewAverage(workers, new Date().getFullYear()),
    invoices: invoices.map(i => ({ projectId: str(i.project_id), projectName: names.get(str(i.project_id)) ?? '', amountCents: Number(i.amount_cents) || 0, status: str(i.status), dueOn: str(i.due_on) })),
    company: { name: str(company[0]?.legal_name) || str(tenant[0]?.name), city: str(company[0]?.city), phone: str(company[0]?.phone) },
    trades: trades.map(t => ({ cz: str(t.name_cs), ua: str(t.name_uk) || str(t.name_cs) })).filter(t => t.cz),
  }
}

export function GrowthWorkspace({ client, tenantId, language, onOpenProject, onNav }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }))
  const [data, setData] = useState<Data | null>(null), [failed, setFailed] = useState(false)
  const [link, setLink] = useState(() => read('ros-review-link:' + tenantId)), [asked, setAsked] = useState<string[]>(() => read('ros-review-asked:' + tenantId).split(',').filter(Boolean))
  const [postLang, setPostLang] = useState<'cz' | 'ua'>('cz'), [copied, setCopied] = useState('')

  useEffect(() => {
    let live = true
    load(client, tenantId).then(v => { if (live) setData(v) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [client, tenantId])

  const [demo] = useState(getDemoMode)
  const kinds = useMemo(() => data ? workKinds(data.objects, data.norms, data.crew, demo) : [], [data, demo])
  const advice = useMemo(() => workAdvice(kinds), [kinds])
  const signals = useMemo(() => data ? moneySignals(data.objects, data.invoices, today, demo) : [], [data, today, demo])
  const candidates = useMemo(() => data ? reviewCandidates(data.objects, demo) : [], [data, demo])
  const done = data ? data.objects.filter(o => o.name.startsWith('ДЕМО') === demo && (o.workStatus === 'finished' || o.accepted)).length : 0
  const post = data ? leadPost(postLang, { company: data.company.name, city: data.company.city, phone: data.company.phone, trades: data.trades.map(t => t[postLang]), done }) : ''
  const pct = (v: number | null) => v === null ? '—' : v.toLocaleString(ua ? 'uk-UA' : 'cs-CZ') + ' %'
  const unit = (u: string, lump: boolean) => lump ? L('за роботу', 'za práci') : '/' + u

  async function copy(text: string, key: string) {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 2000) } catch { setCopied('') }
  }
  function markAsked(id: string) { const next = [...new Set([...asked, id])]; setAsked(next); write('ros-review-asked:' + tenantId, next.join(',')) }
  const msgFor = (c: (typeof candidates)[number], lang: 'cz' | 'ua') => reviewMessage(lang, c.customer, data?.company.name ?? '', link.trim())

  return <div className="content inv-page gr-page">
    <header className="home-head"><div><p className="home-eyebrow">{L('Поради з ваших даних · ДЕМО не входить · нічого не надсилається без вас', 'Rady z vašich dat · DEMO se nepočítá · nic se neodešle bez vás')}</p><h1>{L('Як заробити більше', 'Jak vydělat víc')}</h1></div></header>
    {failed && <p className="bill-empty" role="alert">{L('Не вдалося завантажити дані.', 'Data se nepodařilo načíst.')}</p>}
    {!data && !failed && <p className="bill-empty" role="status">{L('Аналізуємо компанію…', 'Analyzujeme firmu…')}</p>}

    {data && <section className="home-panel inv-panel">
      <h2 className="gr-title">💰 {L('Гроші, які можна забрати вже сьогодні', 'Peníze, které lze získat už dnes')}</h2>
      {signals.length === 0 ? <p className="home-ok">{L('Усе чисто: прострочених фактур і забутих кошторисів немає.', 'Vše v pořádku: žádné faktury po splatnosti ani zapomenuté rozpočty.')}</p>
        : <ul className="gr-signals">{signals.map((s, i) => <li key={i} className={s.kind}>
          <span>{s.text[ua ? 0 : 1]}{s.amountCents ? <b> {crowns(s.amountCents)}</b> : null}</span>
          <button type="button" className="home-btn" onClick={() => s.kind === 'overdue' ? onNav('invoices') : s.projectId ? onOpenProject(s.projectId) : onNav('projects')}>{s.kind === 'overdue' ? L('До фактур', 'K fakturám') : L('Відкрити', 'Otevřít')}</button></li>)}</ul>}
    </section>}

    {data && <section className="home-panel inv-panel">
      <h2 className="gr-title">📈 {L('Які роботи заробляють, а які — ні', 'Které práce vydělávají a které ne')}</h2>
      <p className="rep-lead">{L(`За всіма погодженими кошторисами, з вашими нормами за день і ставками бригади. Ціль — ${TARGET_PCT} % після праці.`, `Ze všech schválených rozpočtů, s vašimi denními normami a sazbami. Cíl — ${TARGET_PCT} % po práci.`)}</p>
      {!data.crew.rateKc && <p className="bill-msg err">{L('У бригади немає ставок — вкажіть їх у «Бригаді», інакше прибуток не порахувати.', 'Tým nemá sazby — doplňte je v «Týmu», jinak zisk nelze spočítat.')}</p>}
      {advice.noNorm > 0 && <p className="bill-msg rep-warn">{L(`Для ${advice.noNorm} видів робіт ще немає норми за день. Впишіть її на екрані об’єкта в «Скільки лишається» — і порада стане точнішою.`, `Pro ${advice.noNorm} druhů prací chybí denní norma. Doplňte ji na obrazovce stavby v «Kolik zbývá».`)}</p>}
      <div className="gr-cols">
        <div><h3 className="ho-sub">{L('Найвигідніші', 'Nejvýhodnější')}</h3>
          {advice.best.length === 0 ? <p className="bill-empty">{L('Поки немає робіт, що дають ціль. Почніть із цін нижче.', 'Zatím žádná práce nedosahuje cíle.')}</p>
            : <ul className="gr-kinds">{advice.best.map(k => <li key={k.key}><span>{k.name}<small>{k.objects} {L('об’єкт.', 'staveb')} · {L('сер. ціна', 'prům. cena')} {k.avgPrice !== null ? crowns(Math.round(k.avgPrice * 100)) : '—'} {unit(k.unit, k.lump)}</small></span><b className="ok">{pct(k.leftPct)}</b></li>)}</ul>}
          {advice.best.length > 0 && <p className="gr-tip">{L('Пропонуйте ці роботи першими й показуйте їх у фото та оголошеннях.', 'Nabízejte tyto práce jako první a ukazujte je ve fotkách a inzerátech.')}</p>}</div>
        <div><h3 className="ho-sub">{L('Підняти ціну', 'Zvýšit cenu')}</h3>
          {advice.fix.length === 0 ? <p className="bill-empty">{L('Збиткових і «тонких» робіт немає.', 'Žádné ztrátové ani «tenké» práce.')}</p>
            : <ul className="gr-kinds">{advice.fix.map(k => <li key={k.key}><span>{k.name}<small>{L('зараз', 'nyní')} {k.avgPrice !== null ? crowns(Math.round(k.avgPrice * 100)) : '—'} → {L('треба', 'potřeba')} <b>{k.fairPrice !== null ? crowns(k.fairPrice * 100) : '—'}</b> {unit(k.unit, k.lump)}</small></span><b className="bad">{pct(k.leftPct)}</b></li>)}</ul>}
          {advice.fix.length > 0 && <p className="gr-tip">{L('Або домовтеся про кращу норму з бригадою — ціну, яку видно тут, рахує та сама логіка, що «Скільки лишається».', 'Nebo se domluvte s partou na lepší normě — počítá se stejně jako «Kolik zbývá».')}</p>}</div>
      </div>
    </section>}

    {data && <section className="home-panel inv-panel">
      <h2 className="gr-title">⭐ {L('Відгуки й рекомендації', 'Recenze a doporučení')}</h2>
      <label className="gr-link"><span>{L('Посилання на ваші відгуки в Google (Firemní profil → «Požádat o recenze»)', 'Odkaz na recenze Google (Firemní profil → «Požádat o recenze»)')}</span>
        <input type="url" placeholder="https://g.page/r/…" value={link} onChange={e => { setLink(e.target.value); write('ros-review-link:' + tenantId, e.target.value) }} /></label>
      {candidates.length === 0 ? <p className="bill-empty">{L('Попросити відгук можна, коли об’єкт здано (підписаний протокол) або роботи завершено.', 'O recenzi lze požádat, když je stavba předaná (podepsaný protokol) nebo dokončená.')} <button type="button" className="home-link" onClick={() => onNav('handover')}>{L('До приймання →', 'K předání →')}</button></p>
        : <ul className="inv-list">{candidates.map(c => { const text = msgFor(c, 'cz'), wasAsked = asked.includes(c.id)
          return <li key={c.id} className="gr-review">
            <div className="inv-what"><strong>{c.customer}</strong><small>{c.name}{wasAsked ? L(' · уже попросили', ' · už požádáno') : ''}</small></div>
            <div className="inv-acts">
              {c.phone && <a className="home-btn primary" href={`https://wa.me/${c.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => markAsked(c.id)}>WhatsApp</a>}
              {c.phone && <a className="home-btn" href={`sms:${c.phone}?body=${encodeURIComponent(text)}`} onClick={() => markAsked(c.id)}>SMS</a>}
              {c.email && <a className="home-btn" href={`mailto:${c.email}?subject=${encodeURIComponent('Hodnocení naší práce')}&body=${encodeURIComponent(text)}`} onClick={() => markAsked(c.id)}>E-mail</a>}
              <button type="button" className="home-link" onClick={() => { void copy(text, c.id); markAsked(c.id) }}>{copied === c.id ? L('скопійовано ✓', 'zkopírováno ✓') : L('копіювати текст', 'kopírovat text')}</button>
            </div></li> })}</ul>}
      {!link.trim() && candidates.length > 0 && <p className="gr-tip">{L('Без посилання текст піде без кнопки «оцінити». Додайте посилання вище — замовнику буде легше залишити відгук.', 'Bez odkazu bude text bez možnosti hodnocení. Přidejte odkaz výše.')}</p>}
    </section>}

    {data && <section className="home-panel inv-panel">
      <h2 className="gr-title">📣 {L('Нові замовлення', 'Nové zakázky')}</h2>
      <div className="gr-cols">
        <div><div className="gr-post-head"><h3 className="ho-sub">{L('Готове оголошення', 'Hotový inzerát')}</h3>
          <div className="home-filter" role="group" aria-label={L('Мова', 'Jazyk')}>{(['cz', 'ua'] as const).map(l => <button key={l} type="button" aria-pressed={postLang === l} onClick={() => setPostLang(l)}>{l.toUpperCase()}</button>)}</div></div>
          <textarea className="gr-post" readOnly rows={7} value={post} aria-label={L('Текст оголошення', 'Text inzerátu')} />
          <div className="inv-acts gr-left"><button type="button" className="home-btn primary" onClick={() => void copy(post, 'post')}>{copied === 'post' ? L('Скопійовано ✓', 'Zkopírováno ✓') : L('Копіювати', 'Kopírovat')}</button></div>
          {(!data.company.city || !data.company.phone) && <p className="gr-tip">{L('Додайте місто й телефон у «Профіль компанії» — вони потраплять в оголошення.', 'Doplňte město a telefon v «Profilu firmy».')}</p>}</div>
        <div><h3 className="ho-sub">{L('Де публікувати', 'Kde inzerovat')}</h3>
          <ul className="gr-places">{LEAD_PLACES.map(p => <li key={p.name}><a href={p.url} target="_blank" rel="noreferrer">{p.name} ↗</a><small>{p.note[ua ? 0 : 1]}</small></li>)}</ul>
          <p className="gr-tip">{L('Найкраще працюють фото «до / після» з ваших протоколів здачі.', 'Nejlépe fungují fotky «před / po» z předávacích protokolů.')}</p></div>
      </div>
    </section>}
  </div>
}
