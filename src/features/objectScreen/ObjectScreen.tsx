import { translateObjectCopy } from '../../domain/i18n/objectCopy'
import { MissingCs } from './MissingCs'
import { useDnaTerms } from '../dna/useDnaTerms'
import { displayOwnerTerm } from '../../domain/i18n/dna'
import { useT } from '../../shared/i18n/useT'
/* Live object screen (OBJECT-PARITY-01). Structure, copy and order follow docs/preview/object_screen.html.
   Money logic lives in src/domain/objectScreen.ts; persistence goes through the existing working-estimate reader/writer. */
import './objectScreen.css'
import launcherIcon from '../../../references/renovation-ai-assistant.png'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language, WorkingEstimate, EstimateLeaveGuard } from '../estimates/types'
import { emptyEstimate } from '../estimates/utils/estimate'
import { useWorkCatalog } from './useWorkCatalog'
import { MaterialCalcDialog, QtyCalcDialog } from './CalcTools'
import { invoiceSlots, lifecycleError, useLifecycle } from './useLifecycle'
import { readWorkingEstimate, saveWorkingCosts, saveWorkingEstimate } from '../estimates/services/estimate'
import { onlyCostsChanged } from '../../domain/estimateCosts'
import { CATS, assistantNotes, chatReply, estimateTotals, fmt, readiness, type Lang, type ObjectState } from '../../domain/objectScreen'
import { contractPriceCents } from '../../domain/portfolio'
import { addWorkRow, setPrice, setWorkField, toScreenModel, briefPatchFromDraft, type BriefDraft, type BriefValues, type ProjectRecord, addMaterialCost } from '../../domain/objectScreenAdapter'
import { withSubcontractLabor } from '../../domain/subOffer'
import { Drawer } from './AssistantDrawer'
import { BriefCard } from './BriefCard'
import { CostsCard } from './CostsCard'
import { SubcontractCard } from './SubcontractCard'
import { AddendaCard } from './AddendaCard'
import { ClientCorner } from './ClientCorner'
import { EstimateCard } from './EstimateCard'
import { InvoicesCard, SendCard, StartCard } from './LifecycleCards'
import { PortalLinkCard } from '../portal/PortalLinkCard'
import { ProfitCard } from './ProfitCard'
import { MoneyPanel, PriceCard } from './PriceMoney'
import { Header, LockedStage, NextBar } from './StageHeader'
import { TourOverlay } from './TourOverlay'
import type { ChatMsg, Toast } from './types'

/* Short reasons for controls whose data contract does not exist yet (BLOCKED_DATA_CONTRACT). */

type Props = {
  client: ReturnType<typeof createClient>; tenantId: string; project: ProjectRecord & { tenant_id: string; state: string }; language: Language
  loadBrief: () => Promise<BriefValues>
  saveBrief: (patch: Partial<BriefValues>) => Promise<BriefValues>
  saveIdentity: (name: string, customer: string) => Promise<{ name: string; customer_name: string | null }>
  onBack: () => void
  onDelete: () => Promise<void>
  canDelete: boolean
  registerLeaveGuard?: (guard: EstimateLeaveGuard | null) => void
}


export function ObjectScreen({ client, tenantId, project, language, loadBrief, saveBrief, saveIdentity, onBack, onDelete, canDelete, registerLeaveGuard }: Props) {
  const t = useT(language)
  const ownerTerms = useDnaTerms(client, tenantId)
  const [doc, setDoc] = useState<WorkingEstimate>(() => emptyEstimate())
  const [saved, setSaved] = useState<WorkingEstimate>(() => emptyEstimate())
  const [revision, setRevision] = useState(0)
  const [estimateVersion, setEstimateVersion] = useState<number | null>(null)
  const [status, setStatus] = useState<'loading' | 'loadError' | 'ready' | 'saving' | 'error' | 'conflict'>('loading')
  const [brief, setBrief] = useState<BriefValues | null>(null)
  const [briefError, setBriefError] = useState(false)
  const [briefDraft, setBriefDraft] = useState<BriefDraft>({})
  const [briefState, setBriefState] = useState<'idle' | 'saving' | 'invalid' | 'conflict' | 'error'>('idle')
  const briefLock = useRef(false)
  const [briefOpen, setBriefOpen] = useState(true)
  const [identity, setIdentity] = useState<{ name: string; customer_name: string | null }>({ name: project.name, customer_name: project.customer_name })
  const catalog = useWorkCatalog(client, tenantId)
  const lc = useLifecycle(client, tenantId, project.id)
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({})
  const [closedCosts, setClosedCosts] = useState<Record<string, boolean>>({})
  const [menu, setMenu] = useState(false)
  const [dialog, setDialog] = useState<'leave' | 'delete' | null>(null)
  const [delText, setDelText] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [delError, setDelError] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [drawer, setDrawer] = useState<{ n: number } | null>(null)
  /* UX-03: one Рулетка, one language — the panel speaks the app's language (no separate UA/CZ switch). */
  const lang: Lang = language
  const setLang = (value: Lang) => { void value }
  const [chat, setChat] = useState<ChatMsg[]>([])
  const [chatText, setChatText] = useState('')
  const [tour, setTour] = useState<{ id: string; i: number; fresh: boolean } | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const leaveNext = useRef<(() => void) | null>(null)
  const saving = useRef(false)
  const editSequence = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    setStatus('loading')
    readWorkingEstimate(client, tenantId, project.id).then(result => {
      if (!live) return
      setDoc(result.document); setSaved(result.revision ? result.document : emptyEstimate(result.document.source)); setRevision(result.revision); setEstimateVersion(result.estimateVersion); setStatus('ready')
    }).catch(() => { if (live) setStatus('loadError') })
    loadBrief().then(value => { if (live) setBrief(value) }).catch(() => { if (live) setBriefError(true) })
    return () => { live = false }
  }, [client, tenantId, project.id, loadBrief])

  const live = useMemo(() => ({ ...project, ...identity }), [project, identity])
  const model = useMemo(() => toScreenModel(doc, live, brief), [doc, live, brief])
  const savedModel = useMemo(() => toScreenModel(saved, live, brief), [saved, live, brief])
  const L = lc.lifecycle
  const cents = contractPriceCents(L.approved_contract_cents, doc.contractPrice)
  const contractCents = cents ?? 0
  /* The frozen approved price wins; otherwise the price as typed (so a draft does not flicker while typing "12,"). */
  const shownPrice = (typed: string) => { const frozen = contractPriceCents(L.approved_contract_cents, ''); return frozen === null ? typed : String(frozen / 100) }
  const S: ObjectState = { ...model.state, price: shownPrice(doc.contractPrice), version: { n: L.estimate_version, status: L.estimate_status, sentAt: L.estimate_sent_at }, approved: L.estimate_status === 'approved', started: L.work_status !== 'not_started', inv: L.estimate_status === 'approved' ? invoiceSlots(lc.invoices, contractCents) : [] }
  const priceLocked = L.estimate_status === 'sent' || L.estimate_status === 'approved'
  /* P1a: the server saves only a draft estimate; a sent, approved or rejected one changes only through a new version (before work starts) or, later, an addendum. */
  const estimateLocked = lc.status === 'loading' || (lc.status === 'ready' && L.estimate_status !== 'draft' && L.estimate_status !== 'rejected')
  const lockText = L.work_status !== 'not_started' ? 'Роботи вже йдуть: ціна й роботи для замовника зафіксовані (зміни — окремим додатком). «Мої витрати» змінюйте вільно.' : lc.status === 'loading' ? 'Завантажуємо стан кошторису…' : `Кошторис v${L.estimate_version} ${L.estimate_status === 'approved' ? 'погоджено' : 'надіслано'}: роботи й ціну змінює лише нова версія (крок 2 → «Нова версія»). «Мої витрати» змінюйте вільно.`
  const R = readiness(S)
  const dirty = status !== 'loading' && status !== 'loadError' && JSON.stringify(doc) !== JSON.stringify(saved)
  const notes = assistantNotes(S, R, lang)

  const showToast = useCallback((text: string, undo?: () => void, userTerms?: string[]) => setToast({ text, undo, userTerms }), [])
  const briefDirty = Object.keys(briefDraft).length > 0
  useEffect(() => {
    if (!briefDirty) return
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [briefDirty])
  const editBrief = useCallback((patch: BriefDraft) => { setBriefDraft(current => ({ ...current, ...patch })); setBriefState('idle') }, [])
  const saveBriefDraft = useCallback(async () => {
    if (briefLock.current || !Object.keys(briefDraft).length) return
    const { customer, ...rest } = briefDraft
    briefLock.current = true; setBriefState('saving')
    try {
      if (customer !== undefined && customer.trim() !== (identity.customer_name ?? '')) setIdentity(await saveIdentity(identity.name, customer.trim()))
      if (Object.keys(rest).length) setBrief(await saveBrief(briefPatchFromDraft(model.state.project, rest, !!brief?.customer_budget_currency)))
      setBriefDraft({}); setBriefState('idle'); void 0
    } catch (error) {
      const code = error instanceof Error ? error.message : 'error'
      setBriefState(code === 'invalid' ? 'invalid' : code === 'conflict' ? 'conflict' : 'error')
    } finally { briefLock.current = false }
  }, [briefDraft, model, brief, saveBrief, saveIdentity, identity])
  const rename = useCallback(async (name: string) => {
    try { setIdentity(await saveIdentity(name, identity.customer_name ?? '')); showToast('Назву збережено') } catch { showToast('Не вдалося зберегти назву') }
  }, [saveIdentity, identity, showToast])
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 5200); return () => window.clearTimeout(timer) }, [toast])
  useEffect(() => {
    if (!dirty) return
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])

  /* UX-01 autosave: ~800 ms after the last edit; a conflict or error stops it until the owner acts. */
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const saveRef = useRef<() => Promise<boolean>>(async () => true)
  useEffect(() => { saveRef.current = save })
  useEffect(() => {
    if (!dirty || status === 'saving' || status === 'conflict' || status === 'error') return
    const timer = window.setTimeout(() => { void saveRef.current() }, 800)
    return () => window.clearTimeout(timer)
  }, [doc, dirty, status])
  useEffect(() => {
    if (Object.keys(briefDraft).length === 0 || briefState === 'saving' || briefState === 'conflict' || briefState === 'invalid') return
    const timer = window.setTimeout(() => { void saveBriefDraft() }, 1000)
    return () => window.clearTimeout(timer)
  }, [briefDraft, briefState, saveBriefDraft])
  /* SUB-OFFER-01: an accepted subcontractor change carried into the customer's estimate (price left empty — the owner's own) */
  function toCustomer(l: { description: string; quantity: number; unit: string }): boolean {
    const g = S.groups.find(x => /електр|elektr/i.test(x.name)) ?? S.groups[0]
    if (estimateLocked || !g) return false
    return edit(current => { const r = addWorkRow(current, g.id); let d = setWorkField(r.doc, r.id, 'name', l.description); d = setWorkField(d, r.id, 'qty', String(l.quantity).replace('.', ',')); return setWorkField(d, r.id, 'unit', l.unit) })
  }
  function edit(fn: (current: WorkingEstimate) => WorkingEstimate): boolean { if (estimateLocked) { showToast(lockText); return false } editSequence.current++; setDoc(current => fn(current)); if (status === 'error') setStatus('ready'); return true }
  /* Owner costs stay editable after sending, approval and start: only the customer part is frozen. */
  /* SUB-LABOR: the agreed subcontract price becomes the «Праця» cost row (once; updated when the price changes) */
  function syncLabor(subs: { id: string; title: string; who: string; price_cents: number }[]) { setDoc(current => { const next = withSubcontractLabor(current as never, subs) as unknown as typeof current; if (next !== current) editSequence.current++; return next }) }
  function editCosts(fn: (current: WorkingEstimate) => WorkingEstimate): boolean { if (lc.status === 'loading') { showToast(lockText); return false } editSequence.current++; setDoc(current => fn(current)); if (status === 'error') setStatus('ready'); return true }
  async function save(): Promise<boolean> {
    if (saving.current || status === 'conflict' || status === 'loading' || status === 'loadError') return false
    if (!dirty) return true
    if (estimateVersion === null) return false
    saving.current = true; setStatus('saving')
    const snapshot = doc
    try {
      if (estimateLocked && !onlyCostsChanged(saved, snapshot)) { setDoc(saved); setStatus('ready'); showToast(lockText); return false }
      const next = await (estimateLocked ? saveWorkingCosts : saveWorkingEstimate)(client, tenantId, project.id, revision, snapshot, estimateVersion)
      setRevision(next); setSaved(snapshot); setStatus('ready'); setSavedAt(new Date())
      return true
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : null
      if (code === '55000') {
        // Sent or approved meanwhile (e.g. in another tab): these edits cannot be saved; show the saved estimate and the new state.
        setDoc(saved); setStatus('ready'); showToast('Кошторис уже надіслано або погоджено — ці правки не збережено.'); void lc.reload()
        return false
      }
      setStatus(code === '40001' ? 'conflict' : 'error')
      return false
    } finally { saving.current = false }
  }
  useLayoutEffect(() => {
    if (!registerLeaveGuard) return
    registerLeaveGuard(continueLeaving => {
      if (!dirty && !saving.current) { continueLeaving(); return true }
      leaveNext.current = continueLeaving; setDialog('leave'); return false
    })
    return () => registerLeaveGuard(null)
  })

  /* navigation inside the screen: scroll, flash the card, focus inputs */
  /* UX-03: only the chosen stage is on screen. Default = the current stage; a jump to a field opens its stage. */
  const [viewPick, setViewPick] = useState<number | null>(null)
  /* The platform tour opens a stage of the ДЕМО object (renovation:object-view → 1–4). */
  useEffect(() => { const on = (e: Event) => { const v = (e as CustomEvent<number>).detail; if (v >= 1 && v <= 4) setViewPick(v) }; window.addEventListener('renovation:object-view', on); return () => window.removeEventListener('renovation:object-view', on) }, [])
  const [calc, setCalc] = useState<{ kind: 'qty'; rowId: string; name: string; unit: string } | { kind: 'mat' } | null>(null)
  const go = useCallback((id: string) => {
    const stageOf = /^(sec-send)$/.test(id) ? 2 : /^(sec-start)$/.test(id) ? 3 : /^sec-invoices$/.test(id) ? 4 : /^(sec-estimate|sec-costs|sec-price|f-price|r-|m-|c-|cg-)/.test(id) ? 1 : 0
    if (stageOf) setViewPick(stageOf)
    const rowId = /^(r|m)-(.*)-(name|qty|unit|price|amount)$/.exec(id)?.[2]
    if (rowId) {
      const group = S.groups.find(g => g.rows.some(r => r.id === rowId))
      if (group && closedGroups[group.id]) setClosedGroups(previous => ({ ...previous, [group.id]: false }))
    }
    const costGroup = /^c-(.*)-(name|amount)$/.exec(id)?.[1]
    if (costGroup) { const k = CATS.find(key => S.costs[key].rows.some(r => r.id === costGroup)); if (k && closedCosts[k]) setClosedCosts(previous => ({ ...previous, [k]: false })) }
    if (id.startsWith('f-') && !briefOpen) setBriefOpen(true)
    setFocusId(id)
  }, [S, closedGroups, closedCosts, briefOpen])
  useEffect(() => {
    if (!focusId) return
    const id = focusId; setFocusId(null)
    requestAnimationFrame(() => {
      const el = document.getElementById(id); if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const card = el.closest('.card') ?? el
      card.classList.add('flash'); window.setTimeout(() => card.classList.remove('flash'), 1700)
      if (/^(f-|r-|c-|m-|g-)/.test(id)) window.setTimeout(() => (el as HTMLElement).focus({ preventScroll: true }), 300)
    })
  }, [focusId])

  /* Esc closes tour, then dialog, then drawer, then menu */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (tour) setTour(null)
      else if (dialog) setDialog(null)
      else if (drawer) setDrawer(null)
      else if (menu) setMenu(false)
      else return
      event.preventDefault()
    }
    const onClick = (event: MouseEvent) => { if (menu && menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(false) }
    document.addEventListener('keydown', onKey); document.addEventListener('click', onClick)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('click', onClick) }
  }, [tour, dialog, drawer, menu])

  async function lifecycle(action: Parameters<typeof lc.act>[0], ok: string) {
    if (action === 'send' && dirty && !(await save())) return
    const editsAtTransition = editSequence.current
    try {
      await lc.act(action)
    } catch (error) { showToast(lifecycleError(error)); return }
    showToast(ok)
    if (action === 'reopen') {
      // Always take the new version; replace the document only when nothing was edited meanwhile.
      try {
        const result = await readWorkingEstimate(client, tenantId, project.id)
        setEstimateVersion(result.estimateVersion)
        if (!dirty && editSequence.current === editsAtTransition) { setDoc(result.document); setSaved(result.document); setRevision(result.revision) }
      } catch { showToast('Нову версію відкрито. Оновіть сторінку, щоб продовжити правки.') }
    }
  }
  function takePrice() {
    const previous = doc.contractPrice, total = estimateTotals(S.groups).total
    if (!edit(current => setPrice(current, String(total / 100)))) return
    showToast('Ціну договору встановлено: ' + fmt(total), () => edit(current => setPrice(current, previous)))
  }
  function sendChat(question?: string) {
    const q = (question ?? chatText).trim(); if (!q) return
    const reply = chatReply(q, S, undefined, lang)
    setChat(previous => [...previous, { who: 'me', text: q }, { who: 'ai', ...reply }])
    setChatText('')
    if (reply.autoTour) { setTour({ id: reply.autoTour, i: 0, fresh: true }); setDrawer(null) }
  }
  function openDrawer(n = 0) { setDrawer({ n }) }
  function startTour(id: string) { setTour({ id, i: 0, fresh: true }); setDrawer(null) }
  async function confirmDelete() {
    setDelBusy(true); setDelError(false)
    try { await onDelete(); setDialog(null) } catch { setDelError(true) } finally { setDelBusy(false) }
  }
  async function leaveSave() { if (await save()) { setDialog(null); const next = leaveNext.current; leaveNext.current = null; next?.() } }
  function leaveOut() { setDoc(saved); setDialog(null); const next = leaveNext.current; leaveNext.current = null; showToast('Вийшли без збереження'); window.setTimeout(() => next?.(), 0) }

  if (status === 'loading') return <div className="object-screen" ref={root}><div className="wrap"><p className="msg" role="status">{t("Завантаження…")}</p></div></div>
  if (status === 'loadError') return <div className="object-screen" ref={root}><div className="wrap"><div className="note bad" role="alert"><span>⚠</span><span>{t("Не вдалося завантажити кошторис. Оновіть сторінку.")}</span></div></div></div>

  const curStage = R.stages.find(st => st.cur)?.id ?? 4
  const view = viewPick ?? curStage
  const ui = { closedGroups, setClosedGroups, closedCosts, setClosedCosts, go }
  return <div className="object-screen" ref={root}>
    <div className="wrap">
      <Header language={language} S={S} R={R} dirty={dirty} status={status} savedAt={savedAt} menu={menu} menuRef={menuRef} canDelete={canDelete} onBack={onBack} onSave={() => void save()} onMenu={() => setMenu(value => !value)} onAskDelete={() => { setMenu(false); setDelText(''); setDelError(false); setDialog('delete') }} view={view} onView={setViewPick} onRename={name => void rename(name)} />
      <div className="nextwrap"><NextBar language={language} S={S} R={R} go={go} takePrice={takePrice} approve={() => void lifecycle('approve', 'Позначено: замовник погодив')} /></div>
      <div className="grid"><div className="col">
        {view <= 3 && <BriefCard language={language} S={S} open={briefOpen} onToggle={() => setBriefOpen(value => !value)} error={briefError} budgetCurrency={model.budgetCurrency} draft={briefDraft} onEdit={editBrief} onSave={() => void saveBriefDraft()} onDiscard={() => { setBriefDraft({}); setBriefState('idle') }} state={briefState} />}
        {view === 1 && <>
          {estimateLocked && <LockedStage language={language} text={lockText} />}
          <EstimateCard ownerTerms={ownerTerms} language={language} S={S} R={R} doc={doc} edit={edit} ui={ui} showToast={showToast} setFocus={setFocusId} legacyHidden={model.legacyHidden} catalog={catalog} onQtyCalc={r => setCalc({ kind: 'qty', rowId: r.id, name: r.name, unit: r.unit })} />
          <PriceCard language={language} S={S} R={R} doc={doc} edit={edit} takePrice={takePrice} go={go} locked={priceLocked || estimateLocked} />
          <CostsCard ownerTerms={ownerTerms} language={language} S={S} R={R} edit={editCosts} ui={ui} showToast={showToast} setFocus={setFocusId} origin={model.costOrigin} onMatCalc={() => setCalc({ kind: 'mat' })} />
        </>}
        {view === 2 && <SubcontractCard onLabor={syncLabor} onToCustomer={toCustomer} client={client} tenantId={tenantId} projectId={project.id} projectName={S.project.name} address={S.project.address} language={language} work={doc.rows.work as never} showToast={showToast} />}
        {view === 2 && <SendCard language={language} S={S} R={R} busy={lc.busy || status === 'saving'} invoices={lc.invoices} run={lifecycle} />}
        {view === 3 && (S.approved ? <StartCard language={language} S={S} R={R} busy={lc.busy} finished={L.work_status === 'finished'} run={lifecycle} /> : <LockedStage language={language} text="Відкриється, коли замовник погодить кошторис." />)}
        {(view === 1 || view === 4) && <ProfitCard client={client} tenantId={tenantId} projectId={project.id} S={S} contractCents={contractCents} taxMode={doc.taxMode} invoices={lc.invoices} t={t} />}
        {(view === 3 || view === 4) && S.approved && <AddendaCard client={client} tenantId={tenantId} projectId={project.id} language={language} baseCents={contractCents} estimateVersion={S.version.n} showToast={showToast} onInvoiced={() => void lc.reload?.()} />}
        {view !== 2 && <SubcontractCard onLabor={syncLabor} onToCustomer={toCustomer} client={client} tenantId={tenantId} projectId={project.id} projectName={S.project.name} address={S.project.address} language={language} work={doc.rows.work as never} showToast={showToast} />}
        {view === 4 && <InvoicesCard language={language} S={S} lc={lc} contractCents={contractCents} showToast={showToast} client={client} tenantId={tenantId} />}
        {view !== 3 && <ClientCorner client={client} tenantId={tenantId} projectId={project.id} projectName={S.project.name} version={S.version.n} groups={S.groups} language={language} ownerTerms={ownerTerms} showToast={showToast} />}
        {(view === 2 || view === 4) && <section className="card" id="sec-portal"><PortalLinkCard client={client} kind="customer" targetId={project.id} name={identity.name} phone={S.project.phone} t={t} /></section>}
      </div><MoneyPanel language={language} S={S} R={R} invoices={lc.invoices} contractCents={contractCents} /></div>
    </div>
    {calc?.kind === 'qty' && <QtyCalcDialog language={language} workName={displayOwnerTerm(calc.name, language, ownerTerms)} objectArea={S.project.area} onClose={() => setCalc(null)} onApply={qty => { const c0 = calc; const ok = edit(current => { const next = setWorkField(current, c0.rowId, 'qty', qty); return c0.unit ? next : setWorkField(next, c0.rowId, 'unit', 'м²') }); setCalc(null); if (ok) showToast('Кількість: ' + qty + ' м²') }} />}
    {calc?.kind === 'mat' && <MaterialCalcDialog language={language} objectArea={S.project.area} purchase={S.project.purchase} onClose={() => setCalc(null)} onApply={(name, amount, payer) => { const ok = editCosts(current => addMaterialCost(current, name, amount, payer)); setCalc(null); if (ok) showToast('Матеріал додано в «Мої витрати»') }} />}
    {drawer && <Drawer n={drawer.n} S={S} R={R} saved={{ ...savedModel.state, price: shownPrice(saved.contractPrice) }} dirty={dirty} lang={lang} setLang={setLang} chat={chat} chatText={chatText} setChatText={setChatText} sendChat={sendChat} close={() => setDrawer(null)} openDrawer={openDrawer} go={id => { setDrawer(null); go(id) }} startTour={startTour} />}
    {!drawer && <button className="launcher" data-component="AssistantLauncher" type="button" aria-label={t((lang === 'cz' ? 'Otevřít Metrinku' : 'Відкрити Рулетку') + (notes.length ? (lang === 'cz' ? '. Poznámek: ' : '. Зауважень: ') + notes.length : ''))} title={t((lang === 'cz' ? 'Otevřít Metrinku' : 'Відкрити Рулетку') + (notes.length ? (lang === 'cz' ? '. Poznámek: ' : '. Зауважень: ') + notes.length : ''))} onClick={() => openDrawer(0)}><img src={launcherIcon} alt="" width={64} height={64} />{notes.length > 0 && <span className="bell"><i>🔔</i><b>{notes.length}</b></span>}</button>}
    {dialog === 'leave' && <div className="overlay" onClick={event => { if (event.target === event.currentTarget) setDialog(null) }}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dh"><h3 id="dh">{t("Є незбережені зміни")}</h3><p>{t("Якщо вийти зараз, зміни не буде збережено.")}</p>{(status === 'error' || status === 'conflict') && <p role="alert" className="msg bad">{t(status === 'conflict' ? 'Кошторис змінився в іншому місці. Оновіть сторінку.' : 'Не вдалося зберегти. Спробуйте ще раз.')}</p>}<div className="btns"><button className="btn primary" type="button" autoFocus onClick={() => setDialog(null)}>{t("Залишитись")}</button><button className="btn" type="button" disabled={status === 'saving' || status === 'conflict'} onClick={() => void leaveSave()}>{t("Зберегти і вийти")}</button><button className="btn" type="button" onClick={leaveOut}>{t("Вийти без збереження")}</button></div></div></div>}
    {dialog === 'delete' && <div className="overlay" onClick={event => { if (event.target === event.currentTarget && !delBusy) setDialog(null) }}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dh"><h3 id="dh">{t("Видалити об'єкт?")}</h3><p>{t("Кошторис, витрати й рахунки об'єкта буде видалено. Дію не можна скасувати. Введіть назву «")}{S.project.name}{t('», щоб підтвердити.')}</p><input id="f-del" value={delText} onChange={event => setDelText(event.target.value)} aria-label={t("Назва об'єкта для підтвердження")} autoComplete="off" autoFocus />{delError && <p role="alert" className="msg bad">{t("Не вдалося видалити об'єкт.")}</p>}<div className="btns"><button className="btn danger" type="button" disabled={delBusy || !(delText.trim() === S.project.name.trim() && S.project.name.trim() !== '')} onClick={() => void confirmDelete()}>{t("Видалити назавжди")}</button><button className="btn" type="button" disabled={delBusy} onClick={() => setDialog(null)}>{t("Скасувати")}</button></div></div></div>}
    {toast && <div className="toast" role="status" aria-live="polite"><span>{translateObjectCopy(toast.text, t, toast.userTerms ?? [])}</span>{toast.undo && <button type="button" onClick={() => { toast.undo?.(); setToast(null) }}>{t("Скасувати")}</button>}</div>}
    {tour && <TourOverlay language={language} tour={tour} setTour={setTour} onDone={() => showToast('Підказку завершено')} />}
    {import.meta.env.DEV && language === 'cz' && <MissingCs />}
  </div>
}

/* Name saves on Enter or when the field loses focus; Esc restores the saved name. */
