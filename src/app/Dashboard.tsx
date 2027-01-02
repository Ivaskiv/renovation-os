import { useBackdropDismiss } from '../shared/ui/useBackdropDismiss'
import { DnaDictionary } from '../features/dna/DnaDictionary'
import { BrandMark } from './BrandMark'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { money } from '../features/estimates'
import type { EstimateAnalysisRequest, EstimateLeaveGuard, Language } from '../features/estimates'
import type { OwnerIdentity } from '../features/auth/types'
import { CrewWorkspace } from '../features/crew/CrewWorkspace'
import { FinanceWorkspace } from '../features/finance/FinanceWorkspace'
import { projectColorMap } from '../features/crew/calendar'
import { ProjectsPanel, listProjects } from '../features/projects/ProjectsPanel'
import type { Project } from '../features/projects/ProjectsPanel'
import { OwnerAccount } from '../features/account/OwnerAccount'
import { Plans } from '../features/subscriptions/Plans'
import { BillingPanel } from '../features/subscriptions/BillingPanel'
import { takeBillingReturn } from '../features/subscriptions/billing'
import { useDeveloperPlan } from '../features/subscriptions/useDeveloperPlan'
import type { AccountTab } from '../features/account/OwnerAccount'
import { navigationHash, parseNavigation } from './navigation'
import { HomeOverview } from './home/HomeOverview'
import { DemoCard } from './home/DemoCard'
import { InvoicesWorkspace } from '../features/invoices/InvoicesWorkspace'
import { ReportsWorkspace } from '../features/reports/ReportsWorkspace'
import { HandoverWorkspace } from '../features/handover/HandoverWorkspace'
import { GrowthWorkspace } from '../features/growth/GrowthWorkspace'
import { FeedbackDialog } from '../features/feedback/FeedbackDialog'
import { ownerFeedback } from '../features/feedback/ownerFeedback'
import { PlatformTour } from '../features/tour/PlatformTour'
import { NetIncomeWorkspace } from '../features/net/NetIncomeWorkspace'
import { NewObjectGuide } from '../features/tour/NewObjectGuide'
import { guideKey, readGuide, type GuideState } from '../domain/newObjectGuide'
import { AssistantChat } from '../features/assistant/AssistantChat'
import { Dictation } from '../shared/ui/Dictation'
import { FirstRun } from './home/FirstRun'
import { DemoOffer } from './home/DemoOffer'
import { DEMO_OFFER_KEY, DEMO_OFFER_LATER_KEY, demoOfferSeen, showDemoOffer } from '../domain/demoOffer'
import { FIRST_RUN_KEY, showFirstRun } from '../domain/firstRun'
import { GUEST_TOUR_KEY, autoGuestTour } from '../domain/guest'
import { GuestBanner } from '../features/guest/GuestBanner'
import { setAutoTranslate } from '../shared/i18n/autoTranslate'
import { useCzScreen } from '../shared/i18n/useCzScreen'
import { RolePreview } from '../features/roles/RolePreview'
import type { PreviewRole } from '../domain/rolePreview'
import { NAV_GROUPS, SECTION_LABEL, groupOf, type GroupId } from '../domain/navGroups'
import { ensureDemo } from '../features/tour/demoApi'
import { readProgress, tourKey } from '../domain/platformTour'
import { setDemoMode, useDemoMode } from './demoMode'
import { pragueToday, useHomeFacts } from './home/useHomeFacts'
import type { NavigationState, Section } from './navigation'
import { useFeedbackCount } from '../features/developer/useFeedbackCount'
import '../features/developer/notify.css'
import assistantIcon from '../../references/renovation-ai-assistant.png'

type StepHelp = { title: string; description: string; origin: HTMLButtonElement; projectId: string; checkId: number; status: 'done' | 'current' | 'pending' }
function AssistantLauncher({ language, context, analysisRequest, route, selectedProjectId, view, clearContext, chat }: { chat: { client: ReturnType<typeof createClient>; tenantId: string; company: string; openProject: (id: string) => void; changed: () => void }; language: Language; context: StepHelp | null; analysisRequest: EstimateAnalysisRequest | null; route: NavigationState; selectedProjectId: string | null; view: 'route' | 'account' | 'plans'; clearContext: () => void }) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  const ua = language === 'ua'
  const activeContext = context && view === 'route' && route.section === 'projects' && route.projectId === context.projectId && selectedProjectId === context.projectId ? context : null
  const activeAnalysis = analysisRequest && view === 'route' && route.section === 'projects' && route.workspace === 'estimate' && route.projectId === analysisRequest.projectId && selectedProjectId === analysisRequest.projectId ? analysisRequest : null
  const financial = activeAnalysis?.financial
  const missingLabels: Record<string, [string,string]> = { contractPrice: ['договірна ціна', 'smluvní cena'], materials: ['матеріальні витрати та платники', 'náklady na materiál a plátci'], materialsReview: ['перевірка можливого дублювання матеріалів', 'kontrola možných duplicit materiálu'], transportReview: ['перевірка дублювання транспорту', 'kontrola duplicit dopravy'], laborReview: ['перевірка дублювання праці', 'kontrola duplicit práce'], otherReview: ['перевірка дублювання інших витрат', 'kontrola duplicit ostatních nákladů'], transport: ['транспортні витрати', 'náklady na dopravu'], labor: ['витрати на працю', 'náklady na práci'], other: ['інші витрати', 'ostatní náklady'], equipment: ['обладнання', 'vybavení'], subcontracting: ['субпідряд', 'subdodávky'], overhead: ['накладні витрати', 'režijní náklady'], reserve: ['резерв', 'rezerva'] }
  const isOpen = open || activeContext !== null
  useEffect(() => {
    const node = dialog.current
    if (isOpen && node && !node.open) node.showModal()
    return () => { if (node?.open) node.close() }
  }, [isOpen])
  function close() { dialog.current?.close(); setOpen(false); (activeContext?.origin ?? launcher.current)?.focus(); clearContext() }
  const backdrop = useBackdropDismiss(close)
  const guidance = view === 'account' ? (ua ? 'У кабінеті власника переглядайте налаштування облікового запису.' : 'V účtu majitele najdete nastavení účtu.')
    : view === 'plans' ? (ua ? 'Тут можна переглянути тарифи та їх доступність.' : 'Zde si můžete prohlédnout tarify a jejich dostupnost.')
    : route.section === 'projects' ? (route.invalid || !route.projectId || route.projectId !== selectedProjectId
      ? (ua ? 'Оберіть об’єкт зі списку, щоб відкрити його робочий простір.' : 'Vyberte stavbu ze seznamu a otevřete její pracovní prostor.')
      : ({
          estimate: ua ? 'У кошторисі доступні кроки підготовки; відкрийте допомогу біля потрібного кроку.' : 'V rozpočtu najdete kroky přípravy; otevřete nápovědu u příslušného kroku.',
          invoice: ua ? 'У фактурі можна переглянути чернетку; перегляд, завантаження та надсилання поки недоступні.' : 'Ve faktuře si můžete prohlédnout koncept; náhled, stažení a odeslání zatím nejsou dostupné.',
          overview: ua ? 'У зведенні можна переглянути доступні дані об’єктів.' : 'V přehledu si můžete prohlédnout dostupné údaje staveb.',
          schedule: ua ? 'Графік об’єкта поки недоступний.' : 'Harmonogram stavby zatím není dostupný.',
          risks: ua ? 'Розділ грошей та ризиків поки недоступний.' : 'Sekce peněz a rizik zatím není dostupná.',
        })[route.workspace])
    : route.section === 'shifts' ? (ua ? 'У розділі бригади переглядайте команду та графік.' : 'V sekci týmu si můžete prohlédnout tým a rozvrh.')
    : route.section === 'finance' ? (ua ? 'Тут фінансовий огляд: зарплати бригади за місяць, відрядження й експорт для бухгалтера.' : 'Zde finanční přehled: mzdy týmu, cesty a export pro účetní.')
    : (ua ? 'На головній відкрийте об’єкти або розділ бригади та графіка.' : 'Na přehledu otevřete stavby nebo sekci týmu a rozvrhu.')
  return <>
    <button ref={launcher} type="button" className="ai-launcher" aria-label={ua ? 'Відкрити Рулетку — помічницю' : 'Otevřít asistentku Metrinku'} aria-haspopup="dialog" onClick={() => setOpen(true)}><img src={assistantIcon} alt="" /></button>
    {isOpen && <dialog {...backdrop} ref={dialog} className="ai-panel" aria-labelledby="ai-panel-title" aria-describedby="ai-panel-description" onCancel={event => { event.preventDefault(); close() }}>
      <div className="ai-panel-heading"><div><h2 id="ai-panel-title">{ua ? 'Рулетка' : 'Metrinka'}</h2></div><button type="button" className="modal-close" aria-label={ua ? 'Закрити' : 'Zavřít'} autoFocus onClick={close}><span aria-hidden="true">×</span></button></div>
      <p id="ai-panel-description">{activeContext ? <><strong>{activeContext.title}</strong><br />{ua ? 'Крок' : 'Krok'} {activeContext.checkId} / 7 · {activeContext.status === 'done' ? (ua ? 'Виконано' : 'Hotovo') : activeContext.status === 'current' ? (ua ? 'Поточний' : 'Aktuální') : (ua ? 'Не завершено' : 'Nedokončeno')}<br />{activeContext.description}</> : guidance}</p>
      {!activeAnalysis && !activeContext && <AssistantChat client={chat.client} tenantId={chat.tenantId} company={chat.company} language={ua ? 'ua' : 'cz'} screen={view === 'route' ? route.section : view} onOpenProject={chat.openProject} onChanged={chat.changed} />}
      {activeAnalysis && <div className="ai-analysis" aria-live="polite">
        <p>{ua ? `Збережена версія: ${activeAnalysis.revision}` : `Uložená verze: ${activeAnalysis.revision}`}</p>
        {activeAnalysis.dirty && <p role="status">{ua ? 'Є незбережені зміни. Аналізується остання збережена версія, без цих змін.' : 'Máte neuložené změny. Analyzuje se poslední uložená verze bez těchto změn.'}</p>}
        {financial && <>
          <section aria-label={ua ? 'Фінансовий підсумок' : 'Finanční souhrn'}><h3>{ua ? 'Фінансовий підсумок' : 'Finanční souhrn'}</h3>
            {financial.work !== null && <p>{ua ? 'Вартість робіт' : 'Cena prací'}: <strong>{money(financial.work)}</strong></p>}
            {financial.budget !== null && <p>{ua ? 'Бюджет клієнта' : 'Rozpočet zákazníka'}: <strong>{money(financial.budget).replace(/ Kč$/, financial.currency ? ` ${financial.currency}` : '')}</strong>{!financial.currency && (ua ? ' (валюту не вказано)' : ' (měna neuvedena)')}</p>}
            {financial.difference !== null && <p>{ua ? 'Різниця бюджету та кошторису' : 'Rozdíl rozpočtu a ceny prací'}: <strong>{money(financial.difference)}</strong>. {ua ? 'Це не прибуток.' : 'Nejde o zisk.'}</p>}
            {financial.contractPrice !== null && <p>{ua ? 'Договірна ціна' : 'Smluvní cena'}: <strong>{money(financial.contractPrice)}</strong></p>}
            {financial.cost !== null && <p>{ua ? 'Прогноз витрат' : 'Prognóza nákladů'}: <strong>{money(financial.cost)}</strong></p>}
            {financial.profit !== null && <p>{ua ? 'Прогноз прибутку' : 'Odhad zisku'}: <strong>{money(financial.profit)}</strong></p>}
          </section>
          {financial.profit === null && <section><h3>{ua ? 'Головна проблема' : 'Hlavní problém'}</h3><p>{ua ? 'Прибуток неможливо розрахувати. Бракує даних або потрібна перевірка:' : 'Zisk nelze vypočítat. Chybí údaje nebo je třeba ověřit:'} {financial.missing.map(key => missingLabels[key]?.[ua ? 0 : 1] ?? key).join(', ')}.</p>{financial.missing[0] && <button type="button" className="details-button" onClick={() => { const next = activeAnalysis.openNext; const target = financial.missing[0]; close(); next(target) }}>{financial.missing[0] === 'contractPrice' ? (ua ? 'Вказати договірну ціну' : 'Zadat smluvní cenu') : (ua ? 'Уточнити: ' : 'Doplnit: ') + (missingLabels[financial.missing[0]]?.[ua ? 0 : 1] ?? '')}</button>}</section>}
          {activeAnalysis.reviewRows.length > 0 && <section><h3>{ua ? 'Рядки, що потребують перевірки' : 'Řádky vyžadující kontrolu'}</h3><ul>{activeAnalysis.reviewRows.map(row => <li key={row.id}>{row.name || (ua ? 'Без назви' : 'Bez názvu')} <button type="button" className="details-button" onClick={() => { const next = activeAnalysis.openNext; close(); next('row', row.id) }}>{ua ? 'ПЕРЕВІРИТИ' : 'ZKONTROLOVAT'}</button></li>)}</ul></section>}
        </>}
      </div>}

    </dialog>}
  </>
}

const copy = {
  ua: {
    preview: 'РОБОЧИЙ ПРОСТІР',
    title: 'Все під контролем', subtitle: 'Ваш бізнес в одному місці. Почніть з огляду об’єктів та роботи команди.',
    overview: 'ОГЛЯД', overviewNote: 'Дані для огляду поки недоступні',
    metrics: ['Об’єкти', 'Кошторис', 'Призначені працівники', 'Баланс зарплат'],
    metricNotes: ['Дані недоступні', 'Дані недоступні', 'Дані недоступні', 'Дані недоступні'], noData: 'Немає даних',
    actionsTitle: 'Швидкі дії', actionsSubtitle: 'Усе необхідне для початку роботи',
    actions: ['НОВА STAVBA', 'ПЛАНУВАТИ ЗМІНУ', 'ПІДТВЕРДИТИ ГОДИНИ', 'СТВОРИТИ ФАКТУРУ'],
    actionInfo: 'Дія поки недоступна. Дані не створюються і не зберігаються.', close: 'Закрити',
    projectsTitle: 'Ваші об’єкти', projectsSubtitle: 'Дані про об’єкти поки недоступні.', allProjects: '1 ТЕСТОВИЙ ОБ’ЄКТ',
    projectType: 'ТЕСТОВИЙ ОБ’ЄКТ', estimate: 'КОШТОРИС', details: 'ДЕТАЛІ ОБ’ЄКТА', hide: 'ЗГОРНУТИ',
    source: 'Джерело кошторису', sourceValue: 'Excel · аркуш «Копія аркуша kralupy2»', estimateDisclaimer: 'Це історичний кошторис, а не підтверджений дохід, отримані кошти чи прибуток.',
    shiftsTitle: 'Зміни', shiftsText: 'Дані про зміни поки недоступні.', shiftsHint: 'Тут з’явиться розклад команди, коли зміни будуть додані.',
    financeTitle: 'Фінанси', financeText: 'Фінансових даних поки немає.', financeHint: 'Тут з’явиться фінансовий огляд, коли будуть доступні підтверджені дані.',
    listTitle: "Будівельні об'єкти", listSubtitle: 'Дані про об’єкти поки недоступні.', search: 'Пошук за назвою', searchPlaceholder: 'Назва об’єкта', status: 'Статус', allStatuses: 'Усі статуси', unknownStatus: 'Статус невідомий', noResults: 'Об’єктів не знайдено. Спробуйте інший пошук або фільтр.', historicalEstimate: 'Історичний кошторис', actualCosts: 'Фактичні витрати', workers: 'Призначені працівники', profit: 'Прибуток', client: 'Інформація про клієнта', costsPayments: 'Витрати та платежі',
    footer: 'ПРОСТІР ДЛЯ БУДІВЕЛЬНОГО БІЗНЕСУ',
  },
  cz: {
    workspace: 'PRACOVNÍ PROSTOR', owner: 'Účet majitele', preview: 'PRACOVNÍ PROSTOR',
    title: 'Všechno pod kontrolou.', subtitle: 'Vaše podnikání na jednom místě. Začněte přehledem staveb a práce týmu.',
    overview: 'PŘEHLED', overviewNote: 'Údaje pro přehled zatím nejsou k dispozici',
    metrics: ['Stavby', 'Rozpočet', 'Přiřazení pracovníci', 'Mzdový zůstatek'],
    metricNotes: ['Údaje nejsou k dispozici', 'Údaje nejsou k dispozici', 'Údaje nejsou k dispozici', 'Údaje nejsou k dispozici'], noData: 'Bez údajů',
    actionsTitle: 'Rychlé akce', actionsSubtitle: 'Vše potřebné pro začátek',
    actions: ['NOVÁ STAVBA', 'NAPLÁNOVAT SMĚNU', 'POTVRDIT HODINY', 'VYTVOŘIT FAKTURU'],
    actionInfo: 'Akce zatím není dostupná a žádná data se nevytvářejí ani neukládají.', close: 'Zavřít',
    projectsTitle: 'Vaše stavby', projectsSubtitle: 'Údaje o stavbách zatím nejsou k dispozici.', allProjects: '1 TESTOVACÍ STAVBA',
    projectType: 'TESTOVACÍ STAVBA', estimate: 'ROZPOČET', details: 'DETAIL STAVBY', hide: 'SKRÝT DETAIL',
    source: 'Zdroj rozpočtu', sourceValue: 'Excel · list „Копія аркуша kralupy2“', estimateDisclaimer: 'Jde o historický rozpočet, nikoli o potvrzené výnosy, přijaté peníze ani zisk.',
    shiftsTitle: 'Směny', shiftsText: 'Údaje o směnách zatím nejsou k dispozici.', shiftsHint: 'Po přidání směn se zde zobrazí rozvrh týmu.',
    financeTitle: 'Finance', financeText: 'Zatím nejsou k dispozici žádné finanční údaje.', financeHint: 'Finanční přehled se zobrazí, až budou dostupné potvrzené údaje.',
    listTitle: 'Stavby', listSubtitle: 'Údaje o stavbách zatím nejsou k dispozici.', search: 'Hledat podle názvu', searchPlaceholder: 'Název stavby', status: 'Stav', allStatuses: 'Všechny stavy', unknownStatus: 'Stav neznámý', noResults: 'Žádné stavby nebyly nalezeny. Zkuste jiné hledání nebo filtr.', historicalEstimate: 'Historický rozpočet', actualCosts: 'Skutečné náklady', workers: 'Přiřazení pracovníci', profit: 'Zisk', client: 'Informace o klientovi', costsPayments: 'Náklady a platby',
    footer: 'PROSTOR PRO STAVEBNÍ PODNIKÁNÍ',
  },
}

const sidebarIcons = [
  <g key="0"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></g>,
  <g key="1"><path d="M4 21V5l8-2 8 2v16" /><path d="M9 21v-5h6v5M8 9h2M14 9h2M8 13h2M14 13h2" /></g>,
  <g key="2"><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5a3 3 0 0 1 0 6M18 14c2 .6 3 2.6 3 5" /></g>,
  <g key="3"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16 9.5" /></g>,
  <g key="4"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 15h2" /></g>,
  <g key="dna"><path d="M4 3h7a3 3 0 0 1 3 3v15H7a3 3 0 0 1-3-3zM14 6h6v15h-6M7 8h4M7 12h4" /></g>,
  <g key="5"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></g>,
  <g key="6"><path d="m3 17 6-6 4 4 8-8M15 7h6v6" /></g>,
  <path key="7" d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
]

const groupIcons: Record<GroupId, ReactNode> = {
  today: sidebarIcons[0], objects: sidebarIcons[1], crew: sidebarIcons[2], money: sidebarIcons[4],
  more: <g key="more"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></g>,
}

export function Dashboard({ onSignOut, onRegister, identity, client }: { onSignOut: () => void; onRegister?: () => void; identity: OwnerIdentity; client: ReturnType<typeof createClient> }) {
  const [language, setLanguage] = useState<Language>('ua')
  useCzScreen(language)
  /* I18N-02: the owner's own words, names and rows the dictionary does not know — AI, cached on this device. */
  useEffect(() => {
    if (identity.guest) return
    setAutoTranslate(async (terms, to) => { const r = await client.functions.invoke('translate-terms', { body: { tenantId: identity.tenantId, terms, to } }); return ((r.data as { translations?: Record<string, string> } | null)?.translations) ?? {} })
    return () => setAutoTranslate(null)
  }, [client, identity.tenantId, identity.guest])
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const newFeedback = useFeedbackCount(client, identity.guest !== true)
  const [tourStep, setTourStep] = useState<number | null>(null)
  /* GUIDE-NEW: real-object wizard, kept per company until closed */
  const [guide, setGuide] = useState<GuideState | null>(() => { try { return readGuide(localStorage.getItem(guideKey(identity.tenantId))) } catch { return null } })
  const saveGuide = (g: GuideState | null) => { setGuide(g); try { if (g) localStorage.setItem(guideKey(identity.tenantId), JSON.stringify(g)); else localStorage.removeItem(guideKey(identity.tenantId)) } catch { /* private mode */ } }
  const [stepHelp, setStepHelp] = useState<StepHelp | null>(null)
  const [analysisRequest, setAnalysisRequest] = useState<EstimateAnalysisRequest | null>(null)
  const registerAnalysis = useCallback((request: EstimateAnalysisRequest) => setAnalysisRequest(request), [])
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuTrigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const first = menu.current?.querySelector<HTMLButtonElement>('.drawer-close')
    first?.focus()
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); setMenuOpen(false); menuTrigger.current?.focus(); return }
      if (event.key !== 'Tab' || !menu.current) return
      const controls = Array.from(menu.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
      const firstControl = controls[0], lastControl = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === firstControl) { event.preventDefault(); lastControl?.focus() }
      else if (!event.shiftKey && document.activeElement === lastControl) { event.preventDefault(); firstControl?.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])
  const [today, setToday] = useState(() => new Date())
  useEffect(() => { const timer = window.setInterval(() => setToday(new Date()), 60_000); return () => window.clearInterval(timer) }, [])
  const [route, setRoute] = useState<NavigationState>(() => parseNavigation(typeof window === 'undefined' ? '' : window.location.hash))
  const routeRef = useRef(route)
  const [lastProjectRoute, setLastProjectRoute] = useState<NavigationState>(route.section === 'projects' ? route : { section: 'projects', projectId: null, workspace: 'estimate', invalid: false })
  const [projectsMounted, setProjectsMounted] = useState(route.section === 'projects')
  const [active, setActive] = useState<Section>(route.section)
  const [projectsView, setProjectsView] = useState(route.section === 'projects')
  const [billingReturn] = useState(() => takeBillingReturn())
  const [plansView, setPlansView] = useState(billingReturn !== null)
  const [accountView, setAccountView] = useState(false)
  const [accountTab, setAccountTab] = useState<AccountTab>('profile')
  const { selectedPlan, selectPlan, approvedUser, activePlan, activationBusy, activationError, activatePlan } = useDeveloperPlan(client, identity.tenantId)
  const [projectAction, setProjectAction] = useState(false)
  const [externalAction, setExternalAction] = useState<{ project: Project; action: 'delete' | 'archive' } | null>(null)
  const t = copy[language]

  const [projectRevision, setProjectRevision] = useState(0)
  /* ДЕМО-режим (app/demoMode): real and ДЕМО data never share a screen; switching rebuilds the workspace. */
  const demoMode = useDemoMode()
  const [demoId, setDemoId] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void (async () => { const { data } = await client.from('projects').select('id').eq('tenant_id', identity.tenantId).eq('is_demo', true).limit(1); if (live) setDemoId((data?.[0] as { id?: string } | undefined)?.id ?? null) })()
    return () => { live = false }
  }, [client, identity.tenantId, projectRevision])
  function startTour() { let p = readProgress(null); try { p = readProgress(localStorage.getItem(tourKey(identity.tenantId))) } catch { /* private mode */ } const step = p.done ? 0 : p.step; switchDemo(true, () => setTourStep(step)) }
  /* UX-08: first visit — an invitation to the DEMO tour (the DEMO card stays on Home). */
  const [offerSeen, setOfferSeen] = useState(() => { try { return demoOfferSeen(localStorage.getItem(DEMO_OFFER_KEY(identity.tenantId)), sessionStorage.getItem(DEMO_OFFER_LATER_KEY(identity.tenantId))) } catch { return false } })
  const closeDemoOffer = (forever = true) => { try { if (forever) localStorage.setItem(DEMO_OFFER_KEY(identity.tenantId), 'seen'); else sessionStorage.setItem(DEMO_OFFER_LATER_KEY(identity.tenantId), 'later') } catch { /* private mode */ } setOfferSeen(true) }
  const guest = identity.guest === true
  /* ROLES-01: «Подивитися очима…» — worker / customer page, look-only. */
  const [preview, setPreview] = useState<{ start?: PreviewRole } | null>(null)
  /* UX-07: first visit (no objects yet) — Рулетка's three steps instead of an empty home. */
  const [firstRunDone, setFirstRunDone] = useState(() => { try { return localStorage.getItem(FIRST_RUN_KEY(identity.tenantId)) === 'done' } catch { return false } })
  const finishFirstRun = (projectId: string | null) => {
    try { localStorage.setItem(FIRST_RUN_KEY(identity.tenantId), 'done') } catch { /* private mode */ }
    setFirstRunDone(true); setProjectRevision(v => v + 1)
    if (projectId) applyNavigation({ section: 'projects', projectId, workspace: 'estimate', invalid: false }, 'push')
  }
  function switchDemo(on: boolean, then?: () => void) {
    setDemoMode(on); setProjectResult({ status: 'loading', projects: [] }); setProjectRevision(value => value + 1)
    setLastProjectRoute({ section: 'projects', projectId: null, workspace: 'estimate', invalid: false })
    if (then) setTimeout(then, 0); else navigate('overview')
  }
  const [projectResult, setProjectResult] = useState<{ status: 'loading' | 'ready' | 'error'; projects: Awaited<ReturnType<typeof listProjects>> }>({ status: 'loading', projects: [] })
  const projectColors = projectColorMap(projectResult.projects.map(project => project.id))
  const showOverview = !projectsView && !plansView && !accountView && active !== 'shifts' && active !== 'dna' && active !== 'finance' && active !== 'invoices' && active !== 'reports' && active !== 'net' && active !== 'handover' && active !== 'growth'
  const todayIso = pragueToday(today)
  const homeFacts = useHomeFacts(showOverview ? client : undefined, identity.tenantId, projectRevision, todayIso)
  useEffect(() => {
    if (!showOverview || !client) return
    let current = true
    void Promise.resolve().then(async () => {
      if (current) setProjectResult({ status: 'loading', projects: [] })
      try { const projects = await listProjects(client, identity.tenantId); if (current) setProjectResult({ status: 'ready', projects }) }
      catch { if (current) setProjectResult({ status: 'error', projects: [] }) }
    })
    return () => { current = false }
  }, [client, identity.tenantId, showOverview, projectRevision, demoMode])

  const estimateGuard = useRef<EstimateLeaveGuard | null>(null)
  const registerEstimateGuard = useCallback((guard: EstimateLeaveGuard | null) => { estimateGuard.current = guard }, [])
  function guardEstimateExit(next: () => void) { if (estimateGuard.current) return estimateGuard.current(next); next(); return true }
  function applyNavigation(next: NavigationState, historyMode: 'push' | 'browser', deletedProjectId?: string) {
    const commit = () => {
      if (window.location.hash !== navigationHash(next)) window.history.pushState(null, '', navigationHash(next))
      routeRef.current = next; setRoute(next); setActive(next.section)
      setAccountView(false); setPlansView(false); setProjectsView(next.section === 'projects')
      if (next.section === 'projects') { setLastProjectRoute(next); setProjectsMounted(true) }
    }
    const changesRoute = JSON.stringify(next) !== JSON.stringify(routeRef.current)
    const navigated = changesRoute && deletedProjectId !== lastProjectRoute.projectId ? guardEstimateExit(commit) : (commit(), true)
    if (!navigated && historyMode === 'browser') window.history.replaceState(null, '', navigationHash(routeRef.current))
    return navigated
  }
  const applyNavigationRef = useRef(applyNavigation)
  useEffect(() => { applyNavigationRef.current = applyNavigation })
  useEffect(() => {
    const onBrowserNavigation = () => { const next = parseNavigation(window.location.hash); if (JSON.stringify(next) !== JSON.stringify(routeRef.current)) applyNavigationRef.current(next, 'browser') }
    window.addEventListener('popstate', onBrowserNavigation)
    window.addEventListener('hashchange', onBrowserNavigation)
    return () => { window.removeEventListener('popstate', onBrowserNavigation); window.removeEventListener('hashchange', onBrowserNavigation) }
  }, [])

  function projectCardAction(project: Project, action: 'delete' | 'archive') {
    if (applyNavigation({ section: 'projects', projectId: null, workspace: 'estimate', invalid: false }, 'push')) setExternalAction({ project, action })
  }
  function openProject(id: string) { applyNavigation({ section: 'projects', projectId: id, workspace: 'estimate', invalid: false }, 'push') }

  /* FEEDBACK-NOTIFY: the badge opens the developer tab right at the list of feedback. */
  function openFeedbackAdmin() {
    guardEstimateExit(() => {
      setMenuOpen(false); setProjectsView(false); setPlansView(false); setAccountView(true); setAccountTab('developer')
      window.setTimeout(() => document.getElementById('feedback-admin')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    })
  }
  function openOwnerAccount() {
    guardEstimateExit(() => {
      if (menuOpen) menuTrigger.current?.focus()
      setMenuOpen(false); setProjectsView(false); setPlansView(false); setAccountView(true); setAccountTab('profile')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  }

  function navigate(section: Section) {
    if (menuOpen) menuTrigger.current?.focus()
    setMenuOpen(false)
    const next = section === 'projects' ? lastProjectRoute : { section, projectId: null, workspace: 'estimate' as const, invalid: false }
    applyNavigation(next, 'push')
    if (section === 'projects' || section === 'shifts' || section === 'dna' || section === 'finance' || section === 'invoices' || section === 'reports' || section === 'net' || section === 'handover' || section === 'growth') window.scrollTo({ top: 0, behavior: 'smooth' })
    else requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  /* GUEST-01: a guest came to see the DEMO — the tour starts by itself (once per browser), no setup and no welcome modal. */
  const guestTourStarted = useRef<boolean | null>(null)
  useEffect(() => {
    if (guestTourStarted.current === null) { try { guestTourStarted.current = localStorage.getItem(GUEST_TOUR_KEY(identity.tenantId)) === 'started' } catch { guestTourStarted.current = false } }
    if (!autoGuestTour({ guest, demoMode, touring: tourStep !== null, started: guestTourStarted.current })) return
    guestTourStarted.current = true
    try { localStorage.setItem(GUEST_TOUR_KEY(identity.tenantId), 'started') } catch { /* private mode */ }
    startTour()
  }, [guest, demoMode, tourStep, identity.tenantId]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="app-shell" lang={language === 'ua' ? 'uk' : 'cs'}>
      <header className="mobile-header"><span className="mobile-brand"><BrandMark /><strong>RENOVATION OS</strong></span><button ref={menuTrigger} type="button" className="drawer-trigger" aria-label={language === 'ua' ? 'Відкрити меню' : 'Otevřít nabídku'} aria-expanded={menuOpen} aria-controls="app-navigation" onClick={() => setMenuOpen(true)}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button></header>
      {menuOpen && <button type="button" className="drawer-backdrop" aria-label={language === 'ua' ? 'Закрити меню' : 'Zavřít nabídku'} onClick={() => { setMenuOpen(false); menuTrigger.current?.focus() }} />}
      <aside ref={menu} id="app-navigation" className={menuOpen ? 'sidebar drawer-open' : 'sidebar'}>
        <button type="button" className="drawer-close" aria-label={language === 'ua' ? 'Закрити меню' : 'Zavřít nabídku'} onClick={() => { setMenuOpen(false); menuTrigger.current?.focus() }}>×</button>
        <a className="brand" href="#overview" onClick={event => { event.preventDefault(); navigate('overview') }} aria-label="Renovation OS">
          <BrandMark />
          <span className="brand-name">RENOVATION<span>OS</span><small>BUILD WITH CLARITY</small></span>
        </a>
        <div className="sidebar-label">{t.preview}</div>
        <nav className="navigation" aria-label={t.preview}>
          {NAV_GROUPS.map(g => {
            const isActive = !plansView && !accountView && groupOf(active).id === g.id
            return <button key={g.id} type="button" className={isActive ? 'nav-item active' : 'nav-item'} aria-current={isActive ? 'page' : undefined} onClick={() => navigate(g.sections[0])}><span className="nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{groupIcons[g.id]}</svg></span><span>{g.label[language === 'ua' ? 0 : 1]}</span>{isActive && <span className="nav-dot" />}</button>
          })}
        </nav>
        <button type="button" className="sidebar-feedback" onClick={() => setFeedbackOpen(true)}><span aria-hidden="true">💬</span><span>{language === 'ua' ? 'Відгуки' : 'Napište nám'}</span></button>
        <button type="button" className="sidebar-bottom owner-account-link" onClick={openOwnerAccount}><span className="avatar" aria-hidden="true">{Array.from(identity.companyName)[0].toLocaleUpperCase()}</span><span className="sidebar-identity"><strong>{identity.companyName}</strong><small>{language === 'ua' ? 'Кабінет власника' : 'Účet majitele'}</small></span></button>
      </aside>
      <Dictation client={client} tenantId={identity.tenantId} language={language === 'cz' ? 'cz' : 'ua'} />
      {/* Outside the sidebar: on phones and in Telegram the sidebar is a hidden drawer, and these must still show. */}
      {/* TOUR-PREVIEW: «Подивитися очима…» opened from the tour covers the screen, so the tour waits behind it and comes back on close. */}
      {tourStep !== null && !preview && <PlatformTour language={language} step={tourStep} demoId={demoId}
        setStep={n => { setTourStep(n); try { localStorage.setItem(tourKey(identity.tenantId), JSON.stringify({ step: n, done: false })) } catch { /* private mode */ } }}
        onClose={done => { try { localStorage.setItem(tourKey(identity.tenantId), JSON.stringify({ step: done ? 0 : tourStep, done })) } catch { /* private mode */ } setTourStep(null); switchDemo(false) }}
        ensureDemo={async () => { const id = await ensureDemo(client, identity.tenantId, todayIso); setProjectRevision(value => value + 1); return id }}
        navigate={navigate} openObject={id => applyNavigation({ section: 'projects', projectId: id, workspace: 'estimate', invalid: false }, 'push')} onPreview={role => setPreview({ start: role })} />}
      {guide && !demoMode && tourStep === null && !preview && <NewObjectGuide client={client} tenantId={identity.tenantId} language={language} state={guide} onState={saveGuide} onClose={() => saveGuide(null)}
        goProjects={() => navigate('projects')} goShifts={() => navigate('shifts')} openObject={id => applyNavigation({ section: 'projects', projectId: id, workspace: 'estimate', invalid: false }, 'push')} />}
      {preview && <RolePreview client={client} tenantId={identity.tenantId} ua={language === 'ua'} demoMode={demoMode} today={todayIso} start={preview.start} onClose={() => setPreview(null)} />}
      {!guest && showDemoOffer({ ready: projectResult.status === 'ready', demoMode, touring: tourStep !== null, seen: offerSeen }) &&
        <DemoOffer ua={language === 'ua'} onStart={() => { closeDemoOffer(); startTour() }} onLater={forever => closeDemoOffer(forever)} />}
      {feedbackOpen && <FeedbackDialog lang={language} send={ownerFeedback(client, identity.tenantId, identity.userId)} onClose={() => setFeedbackOpen(false)} />}

      <main className="main" id="overview" key={demoMode ? 'demo' : 'real'}>
        {demoMode && !guest && <div className="demo-banner" role="status"><span>🧪 {language === 'ua' ? 'ДЕМО-режим: ви бачите лише ДЕМО-компанію. Ваші справжні об’єкти, бригада й гроші тут не показуються і не змінюються.' : 'DEMO režim: vidíte jen DEMO firmu. Vaše skutečné stavby, parta a peníze se zde nezobrazují a nemění.'}</span>
          <button type="button" onClick={() => { setTourStep(null); switchDemo(false) }}>{language === 'ua' ? 'Вийти з ДЕМО' : 'Opustit DEMO'}</button></div>}
        <header className="topbar"><span className="topbar-company">{identity.companyName}</span><div className="topbar-right"><details className="profile-menu"><summary aria-label={(language === 'ua' ? 'Профіль' : 'Profil') + (newFeedback ? (language === 'ua' ? ', нових відгуків: ' : ', nové zprávy: ') + newFeedback : '')}><span className="avatar" aria-hidden="true">{Array.from(identity.companyName)[0].toLocaleUpperCase()}</span>{newFeedback > 0 && <span className="notify-badge" aria-hidden="true">{newFeedback > 99 ? '99+' : newFeedback}</span>}</summary><div className="profile-panel"><strong>{identity.companyName}</strong>{identity.email && <span>{identity.email}</span>}{newFeedback > 0 && <button type="button" className="dashboard-signout notify-item" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); openFeedbackAdmin() }}>{language === 'ua' ? '🔔 Нові відгуки: ' : '🔔 Nové zprávy: '}{newFeedback}</button>}<button type="button" className="dashboard-signout" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); openOwnerAccount() }}>{language === 'ua' ? 'Кабінет власника' : 'Účet majitele'}</button><button type="button" className="dashboard-signout" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); guardEstimateExit(() => { setProjectsView(false); setAccountView(false); setPlansView(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }) }}>{language === 'ua' ? 'Тарифи' : 'Tarify'}</button><button type="button" className="dashboard-signout" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); guardEstimateExit(startTour) }}>{language === 'ua' ? '🧪 ДЕМО і тур' : '🧪 DEMO a prohlídka'}</button><button type="button" className="dashboard-signout" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); saveGuide({ startedAt: new Date().toISOString(), projectId: null }); navigate('projects') }}>{language === 'ua' ? '🏗 Нова stavba від А до Я' : '🏗 Nová stavba od A do Z'}</button><button type="button" className="dashboard-signout" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); setPreview({}) }}>{language === 'ua' ? '👁 Подивитися очима…' : '👁 Podívat se očima…'}</button><button type="button" className="dashboard-signout" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); setFeedbackOpen(true) }}>{language === 'ua' ? '💬 Відгуки' : '💬 Napište nám'}</button><button type="button" className="dashboard-signout" onClick={() => guardEstimateExit(onSignOut)}>{language === 'ua' ? 'Вийти' : 'Odhlásit se'}</button></div></details><div className="languages" aria-label="Language"><button type="button" className={language === 'ua' ? 'selected' : ''} aria-pressed={language === 'ua'} onClick={() => setLanguage('ua')}>UA</button><button type="button" className={language === 'cz' ? 'selected' : ''} aria-pressed={language === 'cz'} onClick={() => setLanguage('cz')}>CZ</button></div></div></header>
        {guest && <GuestBanner ua={language === 'ua'} onTour={tourStep === null ? startTour : undefined} onOwnAccount={() => guardEstimateExit(onRegister ?? onSignOut)} />}
        {/* UX-01: the screens of the current group as tabs (hidden inside an open object, so it keeps the whole screen). */}
        {!plansView && !accountView && groupOf(active).sections.length > 1 && !(active === 'projects' && route.projectId) && <nav className="section-tabs" aria-label={groupOf(active).label[language === 'ua' ? 0 : 1]}>
          {groupOf(active).sections.map(sec => <button key={sec} type="button" aria-current={active === sec ? 'page' : undefined} className={active === sec ? 'active' : ''} onClick={() => navigate(sec)}>{SECTION_LABEL[sec][language === 'ua' ? 0 : 1]}</button>)}
        </nav>}
        <div className="content dashboard-home" hidden={!showOverview}>
          {!guest && showFirstRun({ projectsReady: projectResult.status === 'ready', projects: projectResult.projects.length, demoMode, dismissed: firstRunDone }) &&
            <FirstRun client={client} tenantId={identity.tenantId} ua={language === 'ua'} onDone={finishFirstRun} onDemo={() => { finishFirstRun(null); startTour() }} />}
          <HomeOverview language={language} companyName={identity.companyName} now={today} today={todayIso} projects={projectResult} facts={homeFacts} colors={projectColors} onOpen={openProject} onNew={() => { setProjectAction(true); navigate('projects') }} onCrew={() => navigate('shifts')} onAll={() => navigate('projects')}
            client={client} tenantId={identity.tenantId} demoMode={demoMode} onGo={go => 'project' in go ? openProject(go.project) : navigate(go.section)}
            demo={projectResult.status === 'ready' ? <DemoCard client={client} tenantId={identity.tenantId} today={todayIso} language={language} demoId={demoId} demoMode={demoMode} onOpen={id => switchDemo(true, () => openProject(id))} onExit={() => switchDemo(false)} onChanged={() => switchDemo(false)} onTour={startTour} /> : null} />
          <footer><span>RENOVATION OS <b> / </b> {t.footer}</span></footer>
        </div>
        {active === 'shifts' && !projectsView && !plansView && !accountView && <CrewWorkspace key={identity.tenantId} client={client} tenantId={identity.tenantId} language={language} loadProjects={listProjects} onOpenProject={openProject} onDeleteProject={item => projectCardAction(item, 'delete')} onArchiveProject={item => projectCardAction(item, 'archive')} onNewProject={() => { setProjectAction(true); navigate('projects') }} />}
        {active === 'finance' && !projectsView && !plansView && !accountView && <FinanceWorkspace key={identity.tenantId} client={client} tenantId={identity.tenantId} language={language} onCrew={() => navigate('shifts')} />}
        {active === 'growth' && !projectsView && !plansView && !accountView && <GrowthWorkspace key={identity.tenantId} client={client} tenantId={identity.tenantId} language={language} onOpenProject={openProject} onNav={navigate} />}
        {active === 'handover' && !projectsView && !plansView && !accountView && <HandoverWorkspace key={identity.tenantId} client={client} tenantId={identity.tenantId} language={language} onOpenProject={openProject} />}
        {active === 'reports' && !projectsView && !plansView && !accountView && <ReportsWorkspace key={identity.tenantId} client={client} tenantId={identity.tenantId} language={language} onOpenProject={openProject} />}
        {active === 'net' && !projectsView && !plansView && !accountView && <NetIncomeWorkspace key={identity.tenantId} client={client} tenantId={identity.tenantId} language={language} onOpenProject={openProject} />}
        {active === 'invoices' && !projectsView && !plansView && !accountView && <InvoicesWorkspace key={identity.tenantId} client={client} tenantId={identity.tenantId} language={language} onOpenProject={openProject} />}
        {active === 'dna' && !projectsView && !plansView && !accountView && <DnaDictionary key={identity.tenantId} client={client} tenantId={identity.tenantId} language={language} />}
        {accountView && <div className="content"><OwnerAccount identity={identity} language={language} client={client} onNavigate={where => navigate(where)} tab={accountTab} onTab={setAccountTab} plans={<Plans language={language} selected={selectedPlan} onSelect={selectPlan} authorized={!!approvedUser} busy={activationBusy} active={activePlan} error={activationError} onActivate={() => void activatePlan()} billing={<BillingPanel client={client} tenantId={identity.tenantId} language={language} selected={selectedPlan} developer={!!approvedUser} returned={billingReturn} />} />} /></div>}
        {plansView && !accountView && <div className="content"><Plans language={language} selected={selectedPlan} onSelect={selectPlan} authorized={!!approvedUser} busy={activationBusy} active={activePlan} error={activationError} onActivate={() => void activatePlan()} billing={<BillingPanel client={client} tenantId={identity.tenantId} language={language} selected={selectedPlan} developer={!!approvedUser} returned={billingReturn} />} /></div>}
        {projectsMounted && <div id="projects" className="content projects-view" hidden={!projectsView || plansView || accountView}>
          <div className="projects-view-header">
            <div><h1>{t.listTitle}</h1></div>
            <button type="button" className="new-project-button" onClick={() => setProjectAction(value => !value)}><span aria-hidden="true">+</span> {t.actions[0]}</button>
          </div>
          <ProjectsPanel onEstimateAnalysis={registerAnalysis} onEstimateGuard={registerEstimateGuard} onSelectedProject={setSelectedProjectId} onStepHelp={(title, description, origin, context) => setStepHelp({ title, description, origin, ...context })} externalAction={externalAction} clearExternalAction={() => setExternalAction(null)} client={client} tenantId={identity.tenantId} userId={identity.userId} companyName={identity.companyName} language={language} openForm={projectAction} closeForm={() => setProjectAction(false)} route={route.section === 'projects' ? route : lastProjectRoute} onRoute={next => applyNavigation(next, 'push')} onDeleted={id => {
            setProjectResult({ status: 'loading', projects: [] }); setProjectRevision(value => value + 1)
            if (lastProjectRoute.projectId === id) {
              const listRoute: NavigationState = { section: 'projects', projectId: null, workspace: 'estimate', invalid: false }
              if (routeRef.current.section === 'projects' && routeRef.current.projectId === id) applyNavigation(listRoute, 'push', id)
              else setLastProjectRoute(listRoute)
            }
          }} />
          <footer><span>RENOVATION OS <b> / </b> {t.footer}</span></footer>
        </div>}
      </main>
      {/* UX-01: on phones and in Telegram the same 5 places sit at the bottom, within thumb reach. */}
      <nav className="bottom-nav" aria-label={language === 'ua' ? 'Розділи' : 'Sekce'}>
        {NAV_GROUPS.map(g => { const on = !plansView && !accountView && groupOf(active).id === g.id
          return <button key={g.id} type="button" className={on ? 'active' : ''} aria-current={on ? 'page' : undefined} onClick={() => navigate(g.sections[0])}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{groupIcons[g.id]}</svg><span>{g.label[language === 'ua' ? 0 : 1]}</span></button> })}
      </nav>
      {/* The object screen has its own launcher with a bell and one drawer (OBJECT-PARITY-01). */}
      {!(route.section === 'projects' && route.workspace === 'estimate' && !route.invalid && route.projectId && selectedProjectId === route.projectId && !accountView && !plansView) && <AssistantLauncher chat={{ client, tenantId: identity.tenantId, company: identity.companyName, openProject, changed: () => setProjectRevision(v => v + 1) }} analysisRequest={analysisRequest} language={language} context={stepHelp} route={route} selectedProjectId={selectedProjectId} view={accountView ? 'account' : plansView ? 'plans' : 'route'} clearContext={() => setStepHelp(null)} />}
    </div>
  )
}
