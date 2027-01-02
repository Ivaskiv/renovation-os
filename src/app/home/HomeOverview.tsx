import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Language } from '../../features/estimates'
import type { Project } from '../../features/projects/ProjectsPanel'
import { STAGE_LABEL, attentionItems, contractPriceCents, crowns, matchesFilter, moneySummary, newestFirst, stageOf, todaySites } from '../../domain/portfolio'
import type { HomeFilter, ProjectFacts } from '../../domain/portfolio'
import type { HomeFacts } from './useHomeFacts'
import type { createClient } from '@supabase/supabase-js'
import { useDailyTasks } from '../../features/assistant/useDailyTasks'
import type { TaskGo } from '../../domain/dailyTasks'
import assistantImg from '../../../references/renovation-ai-assistant-png.png'
import './home.css'

/* Home: four live figures, one dense list of objects (newest first) that fits the screen, and what needs the owner today. */
const LIST_LIMIT = 12
type Props = {
  language: Language; companyName: string; now: Date; today: string
  projects: { status: 'loading' | 'ready' | 'error'; projects: Project[] }
  facts: HomeFacts; colors: Map<string, string>
  onOpen: (id: string) => void; onNew: () => void; onCrew: () => void; onAll: () => void
  demo?: ReactNode
  client: ReturnType<typeof createClient>; tenantId: string; demoMode: boolean; onGo: (go: TaskGo) => void
}

export function HomeOverview({ language, companyName, now, today, projects, facts, colors, onOpen, onNew, onCrew, onAll, demo, client, tenantId, demoMode, onGo }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [filter, setFilter] = useState<HomeFilter>('active')
  const known = facts.status === 'ready' && !facts.unavailable.lifecycle
  const all: ProjectFacts[] = useMemo(() => newestFirst(projects.projects.map(p => {
    const f = facts.lifecycle.get(p.id) ?? {}
    return { id: p.id, name: p.name, customer: p.customer_name, createdAt: f.createdAt ?? null, estimateStatus: f.estimateStatus ?? 'draft', estimateVersion: f.estimateVersion ?? 1, sentAt: f.sentAt ?? null, workStatus: f.workStatus ?? 'not_started', approvedCents: f.approvedCents ?? null, documentPrice: f.documentPrice ?? null }
  })), [projects.projects, facts.lifecycle])
  /* The list holds one mode only (real or ДЕМО — see app/demoMode), so everything here is counted. */
  const real = all, realIds = new Set(real.map(p => p.id))
  const realInvoices = facts.invoices.filter(i => realIds.has(i.projectId))
  const active = real.filter(p => stageOf(p) !== 'done')
  const shown = all.filter(p => matchesFilter(stageOf(p), filter))
  const attention = useMemo(() => known ? attentionItems(active, realInvoices, today) : [], [known, active, realInvoices, today]) // eslint-disable-line react-hooks/exhaustive-deps
  /* Рулетка's «справи на сьогодні»: attention + crew + payroll + month report, one list (src/domain/dailyTasks.ts). */
  const daily = useDailyTasks(client, tenantId, today, known ? attention : null, demoMode)
  const money = moneySummary(real, realInvoices, today)
  const sites = todaySites(facts.today.filter(a => realIds.has(a.projectId)), real)
  const people = new Set(facts.today.filter(a => sites.some(s => s.projectId === a.projectId)).map(a => a.memberId)).size
  const count = (f: HomeFilter) => real.filter(p => matchesFilter(stageOf(p), f)).length
  const inWork = active.filter(p => stageOf(p) === 'work').length
  const inEstimate = active.filter(p => matchesFilter(stageOf(p), 'estimate')).length
  const longDate = new Intl.DateTimeFormat(ua ? 'uk-UA' : 'cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' }).format(now)
  const date = longDate.charAt(0).toLocaleUpperCase() + longDate.slice(1)
  const created = (iso: string | null) => (iso ? new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', year: '2-digit' }).format(new Date(iso)) : '')
  const dash = '—', ready = facts.status === 'ready', loadingNote = L('завантажуємо…', 'načítáme…')

  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const tap = (go: () => void) => ({ role: 'button', tabIndex: 0, onClick: go, onKeyDown: (e: { key: string; preventDefault: () => void }) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } } })
  return <div className="home">
    <header className="home-head">
      <div><p className="home-eyebrow">{companyName} · {date}</p><h1>{L('Сьогодні', 'Dnes')}</h1></div>
      <div className="home-head-actions">
        <button type="button" className="home-btn" onClick={onCrew}>{L('Графік бригади', 'Rozvrh týmu')}</button>
        <button type="button" className="home-btn primary" onClick={onNew}>＋ {L('Новий об’єкт', 'Nová stavba')}</button>
      </div>
    </header>

    {/* UX-09: the DEMO card is the first thing on Home, not below the fold. */}
    {demo && <div className="home-demo-top">{demo}</div>}

    {/* TAP-01: every number tile opens what it counts */}
    <section id="finance" className="home-kpis" aria-label={L('Головні цифри', 'Hlavní čísla')}>
      <article {...tap(() => { setFilter('active'); jump('home-list-title') })}><span>{L('Активні об’єкти', 'Aktivní stavby')}</span><strong>{projects.status === 'ready' ? active.length : dash}</strong>
        <small>{known ? L(`у роботі ${inWork} · кошторис ${inEstimate}`, `probíhá ${inWork} · rozpočet ${inEstimate}`) : loadingNote}</small></article>
      <article {...tap(onCrew)}><span>{L('Сьогодні на об’єктах', 'Dnes na stavbách')}</span><strong>{facts.status === 'ready' && !facts.unavailable.crew ? people : dash}</strong>
        <small>{!ready ? loadingNote : facts.unavailable.crew ? L('графік недоступний', 'rozvrh není dostupný') : sites.length ? L(`людей · об’єктів: ${sites.length}`, `lidí · staveb: ${sites.length}`) : L('на сьогодні нікого не заплановано', 'na dnes nikdo naplánován')}</small></article>
      <article {...tap(() => onGo({ section: 'invoices' }))}><span>{L('Отримано', 'Přijato')}</span><strong>{facts.status === 'ready' && !facts.unavailable.invoices ? crowns(money.receivedCents) : dash}</strong>
        <small className={money.overdueCents ? 'warn' : ''}>{!ready ? loadingNote : facts.unavailable.invoices ? L('рахунки недоступні', 'faktury nejsou dostupné') : money.overdueCents ? L(`прострочено ${crowns(money.overdueCents)}`, `po splatnosti ${crowns(money.overdueCents)}`) : L(`очікуємо ${crowns(money.expectedCents)}`, `očekáváme ${crowns(money.expectedCents)}`)}</small></article>
      <article className={daily.tasks.length ? 'alert' : ''} {...tap(() => jump('home-attention-title'))}><span>{L('Справи на сьогодні', 'Úkoly na dnes')}</span><strong>{daily.ready ? daily.tasks.length : dash}</strong>
        <small>{!daily.ready ? L('Рулетка перевіряє…', 'Metrinka kontroluje…') : daily.tasks.length ? L('спершу: ', 'nejdřív: ') + daily.tasks[0][ua ? 'ua' : 'cz'].split(':')[0] : L('усе під контролем', 'vše pod kontrolou')}</small></article>
    </section>

    <div className="home-grid">
      <section className="home-panel home-list" aria-labelledby="home-list-title">
        <div className="home-panel-head">
          <h2 id="home-list-title">{L('Об’єкти', 'Stavby')}</h2>
          <div className="home-filter" role="group" aria-label={L('Фільтр', 'Filtr')}>
            {(['active', 'estimate', 'all'] as HomeFilter[]).map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'active' ? L('Активні', 'Aktivní') : f === 'estimate' ? L('Кошторис', 'Rozpočet') : L('Усі', 'Všechny')} <b>{count(f)}</b></button>)}
          </div>
        </div>
        {projects.status === 'loading' && <p className="home-empty" role="status">{L('Завантаження об’єктів…', 'Načítání staveb…')}</p>}
        {projects.status === 'error' && <p className="home-empty" role="alert">{L('Не вдалося завантажити об’єкти. Відкрийте список, щоб спробувати ще раз.', 'Stavby se nepodařilo načíst. Otevřete seznam a zkuste to znovu.')}</p>}
        {projects.status === 'ready' && all.length === 0 && <div className="home-empty"><p>{L('Об’єктів ще немає. Створіть перший — кошторис можна імпортувати з Excel.', 'Zatím nemáte žádné stavby. Vytvořte první — rozpočet lze načíst z Excelu.')}</p><button type="button" className="home-btn primary" onClick={onNew}>＋ {L('Новий об’єкт', 'Nová stavba')}</button></div>}
        {projects.status === 'ready' && all.length > 0 && shown.length === 0 && <p className="home-empty">{L('У цьому фільтрі об’єктів немає.', 'V tomto filtru nejsou žádné stavby.')}</p>}
        {shown.length > 0 && <ul className="home-rows">{shown.slice(0, LIST_LIMIT).map(p => {
          const stage = stageOf(p), price = contractPriceCents(p.approvedCents, p.documentPrice)
          return <li key={p.id}><button type="button" className="home-row" onClick={() => onOpen(p.id)}>
            <span className="home-row-mark" style={{ backgroundColor: colors.get(p.id) }} aria-hidden="true" />
            <span className="home-row-name"><strong>{p.name}</strong><small>{[p.customer || L('клієнт не вказаний', 'zákazník neuveden'), p.createdAt ? L('від ', 'od ') + created(p.createdAt) : ''].filter(Boolean).join(' · ')}</small></span>
            {!known ? <span /> : <span className={'home-stage ' + stage}>{STAGE_LABEL[stage][ua ? 0 : 1]}{stage !== 'draft' && stage !== 'work' && stage !== 'done' ? ` · v${p.estimateVersion}` : ''}</span>}
            <span className="home-row-price">{price !== null ? crowns(price) : <em>{L('ціни ще немає', 'bez ceny')}</em>}</span>
            <span className="home-row-go" aria-hidden="true">›</span>
          </button></li>
        })}</ul>}
        {shown.length > LIST_LIMIT && <button type="button" className="home-more" onClick={onAll}>{L(`Ще ${shown.length - LIST_LIMIT} — усі об’єкти →`, `Dalších ${shown.length - LIST_LIMIT} — všechny stavby →`)}</button>}
        {shown.length > 0 && shown.length <= LIST_LIMIT && <button type="button" className="home-more" onClick={onAll}>{L('Усі об’єкти й архів →', 'Všechny stavby a archiv →')}</button>}
      </section>

      <aside className="home-side">
        <section className="home-panel home-ruler" aria-labelledby="home-attention-title">
          <div className="home-panel-head"><h2 id="home-attention-title"><img src={assistantImg} alt="" />{L('Сьогодні з Рулеткою', 'Dnes s Metrinkou')}</h2></div>
          {!daily.ready ? <p className="home-empty">{L('Рулетка дивиться, що сьогодні важливо…', 'Metrinka zjišťuje, co je dnes důležité…')}</p>
            : daily.tasks.length === 0 ? <p className="home-ok">{L('На сьогодні все зроблено 🎉 Кошториси, рахунки, бригада й зарплати — в порядку.', 'Na dnes je hotovo 🎉 Rozpočty, faktury, parta i výplaty jsou v pořádku.')}</p>
            : <ol className="home-attention home-tasks">{daily.tasks.map(t => <li key={t.key} className={t.rank <= 2 ? 'overdue' : t.rank <= 4 ? 'start' : 'waiting'}>
              <button type="button" onClick={() => onGo(t.go)}><strong>{t[ua ? 'ua' : 'cz'].split(': ')[0]}</strong><span>{t[ua ? 'ua' : 'cz'].split(': ').slice(1).join(': ')}</span></button>
              <button type="button" className="home-snooze" onClick={() => daily.snooze(t.key)} aria-label={L('Відкласти на завтра', 'Odložit na zítra')}>{L('Завтра', 'Zítra')}</button></li>)}</ol>}
          {daily.ready && daily.total > daily.tasks.length && daily.tasks.length > 0 && <p className="home-empty">{L(`Ще справ: ${daily.total - daily.tasks.length} — покажу, коли ці буде зроблено.`, `Další úkoly: ${daily.total - daily.tasks.length} — ukážu je, až budou tyto hotové.`)}</p>}
        </section>
        <section className="home-panel" aria-labelledby="home-today-title">
          <div className="home-panel-head"><h2 id="home-today-title">{L('Сьогодні', 'Dnes')}</h2><button type="button" className="home-link" onClick={onCrew}>{L('Графік →', 'Rozvrh →')}</button></div>
          {!ready ? <p className="home-empty">{L('Завантажуємо графік…', 'Načítáme rozvrh…')}</p> : facts.unavailable.crew ? <p className="home-empty">{L('Графік бригади недоступний.', 'Rozvrh týmu není dostupný.')}</p>
            : sites.length === 0 ? <p className="home-empty">{L('На сьогодні нікого не заплановано.', 'Na dnes není nikdo naplánován.')}</p>
            : <ul className="home-today">{sites.map(s => <li key={s.projectId}><span className="home-row-mark" style={{ backgroundColor: colors.get(s.projectId) }} aria-hidden="true" /><span><strong>{s.projectName}</strong><small>{s.people.join(', ')}</small></span><b>{s.people.length}</b></li>)}</ul>}
        </section>
        {known && money.contractCents > 0 && <section className="home-panel home-money">
          <div className="home-panel-head"><h2>{L('Гроші', 'Peníze')}</h2></div>
          <dl><div><dt>{L('Договори в роботі', 'Smlouvy v realizaci')}</dt><dd>{crowns(money.contractCents)}</dd></div>
            <div><dt>{L('Отримано', 'Přijato')}</dt><dd>{crowns(money.receivedCents)}</dd></div>
            <div><dt>{L('Очікуємо', 'Očekáváme')}</dt><dd>{crowns(money.expectedCents)}</dd></div></dl>
        </section>}
      </aside>
    </div>
  </div>
}
