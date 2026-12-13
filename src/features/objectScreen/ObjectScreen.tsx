/* Live object screen (OBJECT-PARITY-01). Structure, copy and order follow docs/preview/object_screen.html.
   Money logic lives in src/domain/objectScreen.ts; persistence goes through the existing working-estimate reader/writer. */
import './objectScreen.css'
import launcherIcon from '../../../references/renovation-ai-assistant.png'
import checkIcon from '../../../references/renovation-ai-assistant-png.png'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { DraftRow, Language, WorkingEstimate } from '../estimates/types'
import type { EstimateLeaveGuard } from '../estimates/components/EstimateWorkspace'
import { emptyEstimate } from '../estimates/utils/estimate'
import { useWorkCatalog, type CatalogItem } from './useWorkCatalog'
import { invoiceSlots, invoiceTotals, lifecycleError, useLifecycle, type Invoice, type InvoiceKind } from './useLifecycle'
import { czDate, czk, invoiceDocKind, printInvoice } from './invoicePdf'
import { readWorkingEstimate, saveWorkingEstimate } from '../estimates/services/estimate'
import {
  CATS, HELP, fmtDate, validEmail, validPhone, STAGE_CZ, TOURS, UNITS, assistantNotes, chatReply, estimateTotals, facts, fmt, marginCalc, matOf, nextAction, num, ownerBrief, ownerBriefText, pct, readiness, rowAmount, toCents,
  type CostKey, type Group, type Lang, type ObjectState, type Readiness, type Reply, type Row,
} from '../../domain/objectScreen'
import {
  addCost, addGroup, addWorkRow, removeCost, removeEmptyGroup, removeWorkRow, renameGroup, restoreRow, setCost, setMaterial, setPrice, setWorkField, startManual, toScreenModel, toggleNoMaterials,
  briefPatchFromDraft, type BriefDraft, type BriefValues, type ProjectRecord,
} from '../../domain/objectScreenAdapter'

/* Short reasons for controls whose data contract does not exist yet (BLOCKED_DATA_CONTRACT). */
const BLOCKED = {
  brief: 'Редагування цих полів чекає на ORDER-02A.',
  none: 'ще не зберігається',
  noneTitle: 'Підтвердження «Витрат немає» ще не зберігається: у кошторисі немає такого поля.',
  legacy: 'Рішення щодо запису ще не зберігається: у кошторисі немає такого поля.',
  target: 'Ціль маржі ще не зберігається: використовується 25 %.',
  importXlsx: 'Імпорт у наявний об\'єкт ще недоступний: імпорт створює новий об\'єкт.',
  support: 'Канал підтримки ще не підключено.',
}

type Toast = { text: string; undo?: () => void }
type ChatMsg = { who: 'me'; text: string } | ({ who: 'ai' } & Reply)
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

const ESTIMATE_COLS = ['Робота', 'Ціна за од.', 'К-сть', 'Од.', 'Сума'] /* the owner's sheet order */

export function ObjectScreen({ client, tenantId, project, language, loadBrief, saveBrief, saveIdentity, onBack, onDelete, canDelete, registerLeaveGuard }: Props) {
  const [doc, setDoc] = useState<WorkingEstimate>(() => emptyEstimate())
  const [saved, setSaved] = useState<WorkingEstimate>(() => emptyEstimate())
  const [revision, setRevision] = useState(0)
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
  const [checksOpen, setChecksOpen] = useState(true)
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({})
  const [closedCosts, setClosedCosts] = useState<Record<string, boolean>>({})
  const [menu, setMenu] = useState(false)
  const [dialog, setDialog] = useState<'leave' | 'delete' | null>(null)
  const [delText, setDelText] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [delError, setDelError] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [drawer, setDrawer] = useState<{ n: number } | null>(null)
  const [lang, setLang] = useState<Lang>(language === 'cz' ? 'cz' : 'ua')
  const [chat, setChat] = useState<ChatMsg[]>([])
  const [chatText, setChatText] = useState('')
  const [tour, setTour] = useState<{ id: string; i: number; fresh: boolean } | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const leaveNext = useRef<(() => void) | null>(null)
  const saving = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    setStatus('loading')
    readWorkingEstimate(client, tenantId, project.id).then(result => {
      if (!live) return
      setDoc(result.document); setSaved(result.revision ? result.document : emptyEstimate(result.document.source)); setRevision(result.revision); setStatus('ready')
    }).catch(() => { if (live) setStatus('loadError') })
    loadBrief().then(value => { if (live) setBrief(value) }).catch(() => { if (live) setBriefError(true) })
    return () => { live = false }
  }, [client, tenantId, project.id, loadBrief])

  const live = useMemo(() => ({ ...project, ...identity }), [project, identity])
  const model = useMemo(() => toScreenModel(doc, live, brief), [doc, live, brief])
  const savedModel = useMemo(() => toScreenModel(saved, live, brief), [saved, live, brief])
  const L = lc.lifecycle
  const contractCents = L.approved_contract_cents ?? toCents(num(doc.contractPrice))
  const S: ObjectState = { ...model.state, version: { n: L.estimate_version, status: L.estimate_status, sentAt: L.estimate_sent_at }, approved: L.estimate_status === 'approved', started: L.work_status !== 'not_started', inv: L.estimate_status === 'approved' ? invoiceSlots(lc.invoices, contractCents) : [] }
  const priceLocked = L.estimate_status === 'sent' || L.estimate_status === 'approved'
  const R = readiness(S)
  const dirty = status !== 'loading' && status !== 'loadError' && JSON.stringify(doc) !== JSON.stringify(saved)
  const notes = assistantNotes(S, R)

  const showToast = useCallback((text: string, undo?: () => void) => setToast({ text, undo }), [])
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
  }, [briefDraft, model, brief, saveBrief, saveIdentity, identity, showToast])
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
  function edit(fn: (current: WorkingEstimate) => WorkingEstimate) { setDoc(current => fn(current)); if (status === 'error') setStatus('ready') }
  async function save(): Promise<boolean> {
    if (saving.current || status === 'conflict' || status === 'loading' || status === 'loadError') return false
    if (!dirty) return true
    saving.current = true; setStatus('saving')
    const snapshot = doc
    try {
      const next = await saveWorkingEstimate(client, tenantId, project.id, revision, snapshot)
      setRevision(next); setSaved(snapshot); setStatus('ready'); setSavedAt(new Date())
      return true
    } catch (error) {
      setStatus(error && typeof error === 'object' && 'code' in error && error.code === '40001' ? 'conflict' : 'error')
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
  const go = useCallback((id: string) => {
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
    try { await lc.act(action); showToast(ok) } catch (error) { showToast(lifecycleError(error)) }
  }
  function takePrice() {
    const previous = doc.contractPrice, total = estimateTotals(S.groups).total
    edit(current => setPrice(current, String(total / 100)))
    showToast('Ціну договору встановлено: ' + fmt(total), () => edit(current => setPrice(current, previous)))
  }
  function sendChat(question?: string) {
    const q = (question ?? chatText).trim(); if (!q) return
    const reply = chatReply(q, S)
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

  if (status === 'loading') return <div className="object-screen" ref={root}><div className="wrap"><p className="msg" role="status">Завантаження…</p></div></div>
  if (status === 'loadError') return <div className="object-screen" ref={root}><div className="wrap"><div className="note bad" role="alert"><span>⚠</span><span>Не вдалося завантажити кошторис. Оновіть сторінку.</span></div></div></div>

  const ui = { closedGroups, setClosedGroups, closedCosts, setClosedCosts, go }
  return <div className="object-screen" ref={root}>
    <div className="wrap">
      <Header S={S} R={R} dirty={dirty} status={status} savedAt={savedAt} menu={menu} menuRef={menuRef} canDelete={canDelete} onBack={onBack} onSave={() => void save()} onMenu={() => setMenu(value => !value)} onAskDelete={() => { setMenu(false); setDelText(''); setDelError(false); setDialog('delete') }} go={go} onRename={name => void rename(name)} />
      <div className="nextwrap"><NextBar S={S} R={R} go={go} takePrice={takePrice} approve={() => void lifecycle('approve', 'Позначено: замовник погодив')} /></div>
      <div className="grid"><div className="col">
        <BriefCard S={S} open={briefOpen} onToggle={() => setBriefOpen(value => !value)} error={briefError} budgetCurrency={model.budgetCurrency} draft={briefDraft} onEdit={editBrief} onSave={() => void saveBriefDraft()} onDiscard={() => { setBriefDraft({}); setBriefState('idle') }} state={briefState} />
        <EstimateCard S={S} R={R} doc={doc} edit={edit} ui={ui} showToast={showToast} setFocus={setFocusId} legacyHidden={model.legacyHidden} catalog={catalog} />
        <CostsCard S={S} R={R} edit={edit} ui={ui} showToast={showToast} setFocus={setFocusId} origin={model.costOrigin} />
        <PriceCard S={S} R={R} doc={doc} edit={edit} takePrice={takePrice} go={go} locked={priceLocked} />
        <SummaryCard S={S} R={R} />
        <SendCard S={S} R={R} busy={lc.busy || status === 'saving'} invoices={lc.invoices} run={lifecycle} />
        <StartCard S={S} R={R} busy={lc.busy} finished={L.work_status === 'finished'} run={lifecycle} />
        <InvoicesCard S={S} lc={lc} contractCents={contractCents} showToast={showToast} />
      </div><ChecksPanel R={R} S={S} lang={lang} open={checksOpen} onToggle={() => setChecksOpen(value => !value)} go={go} openDrawer={openDrawer} /></div>
    </div>
    {drawer && <Drawer n={drawer.n} S={S} R={R} saved={savedModel.state} dirty={dirty} lang={lang} setLang={setLang} chat={chat} chatText={chatText} setChatText={setChatText} sendChat={sendChat} close={() => setDrawer(null)} openDrawer={openDrawer} go={id => { setDrawer(null); go(id) }} startTour={startTour} />}
    {!drawer && <button className="launcher" data-component="AssistantLauncher" type="button" aria-label={(lang === 'cz' ? 'Otevřít AI asistenta' : 'Відкрити AI-помічника') + (notes.length ? (lang === 'cz' ? '. Poznámek: ' : '. Зауважень: ') + notes.length : '')} title={(lang === 'cz' ? 'Otevřít AI asistenta' : 'Відкрити AI-помічника') + (notes.length ? (lang === 'cz' ? '. Poznámek: ' : '. Зауважень: ') + notes.length : '')} onClick={() => openDrawer(0)}><img src={launcherIcon} alt="" width={64} height={64} />{notes.length > 0 && <span className="bell"><i>🔔</i><b>{notes.length}</b></span>}</button>}
    {dialog === 'leave' && <div className="overlay" onClick={event => { if (event.target === event.currentTarget) setDialog(null) }}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dh"><h3 id="dh">Є незбережені зміни</h3><p>Якщо вийти зараз, зміни не буде збережено.</p>{(status === 'error' || status === 'conflict') && <p role="alert" className="msg bad">{status === 'conflict' ? 'Кошторис змінився в іншому місці. Оновіть сторінку.' : 'Не вдалося зберегти. Спробуйте ще раз.'}</p>}<div className="btns"><button className="btn primary" type="button" autoFocus onClick={() => setDialog(null)}>Залишитись</button><button className="btn" type="button" disabled={status === 'saving' || status === 'conflict'} onClick={() => void leaveSave()}>Зберегти і вийти</button><button className="btn" type="button" onClick={leaveOut}>Вийти без збереження</button></div></div></div>}
    {dialog === 'delete' && <div className="overlay" onClick={event => { if (event.target === event.currentTarget && !delBusy) setDialog(null) }}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dh"><h3 id="dh">Видалити об'єкт?</h3><p>Кошторис, витрати й рахунки об'єкта буде видалено. Дію не можна скасувати. Введіть назву «{S.project.name}», щоб підтвердити.</p><input id="f-del" value={delText} onChange={event => setDelText(event.target.value)} aria-label="Назва об'єкта для підтвердження" autoComplete="off" autoFocus />{delError && <p role="alert" className="msg bad">Не вдалося видалити об'єкт.</p>}<div className="btns"><button className="btn danger" type="button" disabled={delBusy || !(delText.trim() === S.project.name.trim() && S.project.name.trim() !== '')} onClick={() => void confirmDelete()}>Видалити назавжди</button><button className="btn" type="button" disabled={delBusy} onClick={() => setDialog(null)}>Скасувати</button></div></div></div>}
    {toast && <div className="toast" role="status" aria-live="polite"><span>{toast.text}</span>{toast.undo && <button type="button" onClick={() => { toast.undo?.(); setToast(null) }}>Скасувати</button>}</div>}
    {tour && <TourOverlay tour={tour} setTour={setTour} onDone={() => showToast('Підказку завершено')} />}
  </div>
}

/* ---------- header, rail, next action ---------- */
/* Name saves on Enter or when the field loses focus; Esc restores the saved name. */
function TitleInput({ value, onRename }: { value: string; onRename: (name: string) => void }) {
  const [text, setText] = useState(value) /* remounted by key when the saved name changes */
  const commit = () => { const clean = text.trim(); if (!clean) { setText(value); return } if (clean !== value) onRename(clean) }
  return <input id="f-name" className="title-input" value={text} aria-label="Назва об'єкта" autoComplete="off" maxLength={200} onChange={event => setText(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { setText(value); event.currentTarget.blur() } }} />
}
function Header({ S, R, dirty, status, savedAt, menu, menuRef, canDelete, onBack, onSave, onMenu, onAskDelete, go, onRename }: { S: ObjectState; R: Readiness; dirty: boolean; status: string; savedAt: Date | null; menu: boolean; menuRef: React.RefObject<HTMLDivElement | null>; canDelete: boolean; onBack: () => void; onSave: () => void; onMenu: () => void; onAskDelete: () => void; go: (id: string) => void; onRename: (name: string) => void }) {
  const vs = S.version.status
  return <header className="top" data-component="ObjectHeader">
    <div className="top-row">
      <button className="back" type="button" onClick={onBack}>← Об'єкти</button>
      <div className="title-wrap"><TitleInput key={S.project.name} value={S.project.name} onRename={onRename} /></div>
      <span className={'pill ' + (vs === 'draft' ? 'muted' : vs === 'rejected' ? 'bad' : 'info')}>Кошторис v{S.version.n} · {({ draft: 'чернетка', sent: 'надіслано', approved: 'погоджено', rejected: 'відхилено' })[vs]}</span>
      {status === 'error' ? <button className="pill bad" type="button" onClick={onSave}>Не збережено · повторити</button> : status === 'conflict' ? <span className="pill bad" role="alert">Змінено в іншому вікні · оновіть сторінку</span> : status === 'saving' || dirty ? <span className="pill warn" role="status">Зберігаю…</span> : <span className="pill" role="status">Збережено{savedAt ? ' · ' + savedAt.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }) : ''}</span>}
      <div className="menu" ref={menuRef}><button className="icon" type="button" aria-haspopup="menu" aria-expanded={menu} aria-label="Інші дії" onClick={onMenu}>⋯</button>
        {menu && <div className="pop" role="menu"><button role="menuitem" className="danger" type="button" disabled={!canDelete} title={canDelete ? undefined : 'Видалити можна лише чернетку своєї компанії.'} onClick={onAskDelete}>Видалити об'єкт…</button></div>}</div>
    </div>
    <div className="subline">{S.project.customer || 'Клієнт не вказаний'} · {S.project.address || 'адреса не вказана'}</div>
    <ol className="rail" data-component="StageRail" aria-label="Шлях об'єкта">{R.stages.map(st => {
      const sm = st.done ? 'виконано' : st.lock ? 'заблоковано' : st.checks.length ? st.have + ' з ' + st.checks.length + ' перевірок' : 'очікує'
      return <li key={st.id}><button className={'stage' + (st.done ? ' done' : '') + (st.cur ? ' cur' : '') + (st.lock ? ' lock' : '')} type="button" aria-current={st.cur ? 'step' : undefined} onClick={() => go(st.target)}><span className="ix">{st.done ? '✓' : st.id}</span><span><b>{st.name}</b><small>{sm}</small></span></button></li>
    })}</ol>
  </header>
}
function NextBar({ S, R, go, takePrice, approve }: { S: ObjectState; R: Readiness; go: (id: string) => void; takePrice: () => void; approve: () => void }) {
  const n = nextAction(S, R)
  const click = () => { if (n.act === 'takePrice') takePrice(); else if (n.act === 'approve') approve(); else if (n.act === 'newVersion') go('sec-send'); else if (n.act === 'invNext') go('sec-invoices'); else if (n.go) go(n.go) }
  return <div className={'next' + (n.done ? ' done' : '')} data-component="NextActionBanner"><div className="t"><small>Наступна дія</small><b>{n.t}</b><span>{n.d}</span></div>
    <button className="btn primary" type="button" onClick={click}>{n.btn}</button></div>
}

/* ---------- checks panel ---------- */
const CHECK_NAMES: Record<number, string> = { 1: 'Кошторис', 2: 'Перевірка рядків', 3: 'Клієнт', 4: 'Прогноз витрат (за бажанням)', 5: 'Ціна договору', 6: 'Дати та бригада', 7: 'Надсилання замовнику' }
const CHECK_TARGETS: Record<number, string> = { 1: 'sec-estimate', 2: 'sec-estimate', 3: 'f-phone', 4: 'sec-costs', 5: 'sec-price', 6: 'f-start', 7: 'sec-send' }
function ChecksPanel({ R, S, lang, open, onToggle, go, openDrawer }: { R: Readiness; S: ObjectState; lang: Lang; open: boolean; onToggle: () => void; go: (id: string) => void; openDrawer: (n: number) => void }) {
  const cz = lang === 'cz', notes = assistantNotes(S, R)
  /* Check 4 (cost forecast) is advice for the margin, not a gate: shown in stage 1, not counted. */
  let have = 0; for (const n of [1, 2, 3, 5, 6, 7]) if (R.c[n].ok) have++
  return <aside><div className={'checks' + (open ? ' open' : '')} data-component="ChecksPanel"><h3>Перевірки · {have} з 6<button className="btn link tgl" type="button" aria-expanded={open} onClick={onToggle}>{open ? 'Сховати' : 'Показати'}</button></h3>
    <div className="bar"><i style={{ width: (have / 6 * 100) + '%' }}></i></div><div className="body">
      {R.stages.slice(0, 3).map(st => <Fragment key={st.id}><div className="sg">Етап {st.id} · {st.name}</div>{(st.id === 1 ? [1, 2, 4, 5] : st.checks).map(n => {
        const h = HELP[n][lang], noted = notes.some(x => x.n === n)
        return <div className="ck" key={n}><button type="button" onClick={() => go(CHECK_TARGETS[n])}><span className={'dot' + (R.c[n].ok ? ' ok' : '')}>{R.c[n].ok ? '✓' : ''}</span><span><b>{n}. {CHECK_NAMES[n]}</b><small>{R.c[n].detail}</small></span></button>
          <button className="ai-btn" type="button" aria-label={(cz ? 'Nápověda asistenta: ' : 'Підказка помічника: ') + h.t + (noted ? (cz ? '. Je poznámka' : '. Є зауваження') : '')} aria-describedby={'tip-' + n} onClick={() => openDrawer(n)}>?{noted && <span className="dot-note" aria-hidden="true" />}</button>
          <span className="tip" role="tooltip" id={'tip-' + n}>{h.tip}</span></div>
      })}</Fragment>)}
      <div className="msg" style={{ marginTop: 10 }}>Один помічник, сім контекстів: кожна іконка відкриває ту саму допомогу.</div></div></div></aside>
}

/* ---------- brief ---------- */
const BRIEF_MSG = {
  invalid: 'Перевірте значення: площа більша за 0, кімнат ціле число, бюджет число, завершення не раніше початку.',
  conflict: 'Відомості хтось змінив. Оновіть сторінку, щоб побачити актуальні значення.',
  error: 'Не вдалося зберегти. Спробуйте ще раз.',
}
/* Brief fields are saved through save_project_brief (own revision); the customer name through save_project_identity. */
function BriefCard({ S, open, onToggle, error, budgetCurrency, draft, onEdit, onSave, onDiscard, state }: { S: ObjectState; open: boolean; onToggle: () => void; error: boolean; budgetCurrency: string; draft: BriefDraft; onEdit: (patch: BriefDraft) => void; onSave: () => void; onDiscard: () => void; state: 'idle' | 'saving' | 'invalid' | 'conflict' | 'error' }) {
  const p = S.project
  const v = (k: keyof BriefDraft): string => draft[k] ?? (p as unknown as Record<string, string>)[k] ?? ''
  const bud = num(v('budget')), foreign = !!budgetCurrency && budgetCurrency !== 'CZK'
  const sum = [v('area') ? v('area') + ' м²' : '', v('rooms') ? v('rooms') + ' зон' : '', v('purchase') === 'we' ? 'матеріали: підрядник' : 'матеріали: замовник', v('start') && v('end') ? v('start') + ' → ' + v('end') : '', bud > 0 ? 'бюджет ' + fmt(toCents(bud)) : ''].filter(Boolean).join(' · ')
  const dirty = Object.keys(draft).length > 0, busy = state === 'saving'
  const locked = (id: string, label: string, value: string) => <div className="field ro"><label htmlFor={id}>{label}</label><input id={id} className="ro-input" value={value} autoComplete="off" readOnly aria-readonly="true" placeholder="не вказано" /></div>
  const field = (id: string, key: keyof BriefDraft, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <div className="field"><label htmlFor={id}>{label}</label><input id={id} value={v(key)} autoComplete="off" disabled={busy} onChange={event => onEdit({ [key]: event.target.value })} {...extra} /></div>
  const seg = (key: 'purchase' | 'delivery', label: string, opts: [string, string][]) => <div className="seg" role="radiogroup" aria-label={label}>{opts.map(([val, text]) => <button key={val} type="button" role="radio" aria-checked={v(key) === val} disabled={busy} onClick={() => onEdit({ [key]: val })}>{text}</button>)}</div>
  return <section className="card" id="sec-brief" data-component="BriefCard"><div className="card-h"><h2>Відомості про об'єкт</h2><span className="meta">{open ? '' : sum}</span><button className="btn sm" type="button" aria-expanded={open} onClick={onToggle}>{open ? 'Згорнути' : 'Редагувати'}</button></div>
    {open && <>
      <div className="row">{field('f-customer', 'customer', 'Клієнт', { maxLength: 200, placeholder: 'Ім\'я або фірма' })}{field('f-phone', 'phone', 'Телефон', { type: 'tel', inputMode: 'tel', placeholder: '+420 777 123 456' })}{field('f-email', 'email', 'Email', { type: 'text', inputMode: 'email', autoComplete: 'email', autoCapitalize: 'none', spellCheck: false, placeholder: 'name@example.cz' })}</div>
      <div className="row">{field('f-address', 'address', 'Адреса', { placeholder: 'Вулиця, місто, поверх' })}{field('f-area', 'area', 'Площа, м²', { inputMode: 'decimal' })}{field('f-rooms', 'rooms', 'Кімнати / зони', { inputMode: 'numeric' })}</div>
      <div className="row"><div className="field"><span className="lbl">Закупівля матеріалів</span>{seg('purchase', 'Закупівля матеріалів', [['we', 'Підрядник (ми)'], ['customer', 'Замовник']])}</div><div className="field"><span className="lbl">Доставка</span>{seg('delivery', 'Доставка', [['we', 'Підрядник (ми)'], ['customer', 'Замовник'], ['supplier', 'Постачальник']])}</div></div>
      <div className="row">{field('f-start', 'start', 'Початок', { type: 'date' })}{field('f-end', 'end', 'Завершення', { type: 'date' })}{foreign ? locked('f-budget', 'Бюджет замовника, Kč', '') : field('f-budget', 'budget', 'Бюджет замовника, Kč', { inputMode: 'decimal', placeholder: '350 000' })}</div>
      {v('end') && v('start') && v('end') < v('start') && <div className="msg bad">Завершення раніше за початок</div>}
      {foreign && <div className="msg warn">Бюджет вказано в {budgetCurrency}: не порівнюється з цінами в Kč і тут не змінюється.</div>}
      {v('phone').trim() && !validPhone(v('phone')) && <div className="msg bad">Телефон: лише цифри, пробіли, дужки, дефіс і «+».</div>}
      {v('email').trim() && !validEmail(v('email')) && <div className="msg bad">Email має вигляд name@example.cz.</div>}
      <div className="btns" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        {(busy || (dirty && state === 'idle')) && <span className="msg" role="status">Зберігаю…</span>}
        {state === 'error' && <button className="btn sm" type="button" onClick={onSave}>Повторити збереження</button>}
        {dirty && (state === 'invalid' || state === 'conflict') && <button className="btn sm" type="button" onClick={onDiscard}>Скасувати зміни</button>}
      </div>
      {state !== 'idle' && state !== 'saving' && <div className="msg bad" role="alert">{BRIEF_MSG[state]}</div>}
      {error && <div className="msg bad" role="alert">Не вдалося завантажити відомості. Оновіть сторінку.</div>}
    </>}
  </section>
}

/* ---------- estimate ---------- */
type UiState = { closedGroups: Record<string, boolean>; setClosedGroups: React.Dispatch<React.SetStateAction<Record<string, boolean>>>; closedCosts: Record<string, boolean>; setClosedCosts: React.Dispatch<React.SetStateAction<Record<string, boolean>>>; go: (id: string) => void }
type Edit = (fn: (current: WorkingEstimate) => WorkingEstimate) => void
function amountCell(r: Row) {
  const a = rowAmount(r)
  if (a.kind === 'normal') return <>{fmt(a.cents)}</>
  if (a.kind === 'lump') return <>{fmt(a.cents)}<span className="badge">паушально</span></>
  if (a.kind === 'incomplete') return <>—<small>не враховано: {a.why}</small></>
  return <>—</>
}
type Catalog = { items: CatalogItem[]; find: (name: string) => CatalogItem | null; add: (name: string) => Promise<CatalogItem> }
function EstimateCard({ S, R, doc, edit, ui, showToast, setFocus, legacyHidden, catalog }: { S: ObjectState; R: Readiness; doc: WorkingEstimate; edit: Edit; ui: UiState; showToast: (text: string, undo?: () => void) => void; setFocus: (id: string) => void; legacyHidden: number; catalog: Catalog }) {
  const addToLibrary = (name: string) => { catalog.add(name).then(item => showToast('«' + item.name + '» додано в бібліотеку'), () => showToast('Не вдалося додати в бібліотеку')) }
  const T = R.T
  const purchase = S.project.purchase
  function delRow(r: Row) {
    const removed = removeWorkRow(doc, r.id)
    if (!removed.row) return
    const row: DraftRow = removed.row, index = removed.index
    edit(current => removeWorkRow(current, r.id).doc)
    showToast('Рядок «' + (r.name || 'без назви') + '» видалено', () => edit(current => restoreRow(current, 'work', row, index)))
  }
  function addRow(g: Group) { const result = addWorkRow(doc, g.id); edit(() => result.doc); ui.setClosedGroups(previous => ({ ...previous, [g.id]: false })); setFocus('r-' + result.id + '-name') }
  return <section className="card" id="sec-estimate" data-component="EstimateCard"><div className="card-h"><h2>Кошторис</h2><span className="meta">{T.counted} рядків враховано{T.lump ? ' · паушально ' + fmt(T.lump) : ''}</span></div>
    <datalist id="work-catalog">{catalog.items.map(item => <option key={item.id} value={item.name}>{item.unit}</option>)}</datalist><div className="table" role="table" aria-label="Кошторис"><div className="thead" role="row"><div>{ESTIMATE_COLS[0]}</div><div className="r">{ESTIMATE_COLS[1]}</div><div className="r">{ESTIMATE_COLS[2]}</div><div>{ESTIMATE_COLS[3]}</div><div className="r">{ESTIMATE_COLS[4]}</div><div></div></div>
      {S.groups.length === 0 ? <div className="empty" style={{ margin: 12 }}>Кошторис порожній. Імпортуйте таблицю замовника або почніть вручну.<div className="btns"><button className="btn primary sm" type="button" disabled title={BLOCKED.importXlsx}>Імпортувати XLSX</button><button className="btn sm" type="button" onClick={() => { const result = startManual(doc); edit(() => result.doc); setFocus('r-' + result.id + '-name') }}>Почати вручну</button></div><div className="msg">{BLOCKED.importXlsx}</div></div>
      : S.groups.map(g => {
        const open = !ui.closedGroups[g.id], sub = T.groups.find(x => x.id === g.id)?.sub ?? 0, isSection = !g.id.startsWith('auto:')
        return <div className="group" data-component="EstimateGroup" key={g.id}><div className="ghead"><button className="icon" type="button" aria-expanded={open} aria-label={(open ? 'Згорнути' : 'Розгорнути') + ' групу'} onClick={() => ui.setClosedGroups(previous => ({ ...previous, [g.id]: open }))}>{open ? '▾' : '▸'}</button>
          <input id={'g-' + g.id + '-name'} value={g.name} aria-label="Назва групи" readOnly={!isSection} onChange={event => { const value = event.target.value; edit(current => renameGroup(current, g.id, value)) }} />
          <span className="gsum num">{fmt(sub)}</span>{g.rows.length === 0 && isSection ? <button className="icon" type="button" aria-label="Видалити порожню групу" onClick={() => edit(current => removeEmptyGroup(current, g.id))}>×</button> : <span></span>}</div>
          {open && <>{g.rows.map(r => <Fragment key={r.id}><EstimateRow g={g} r={r} edit={edit} onDelete={() => delRow(r)} catalog={catalog} onAddToLibrary={addToLibrary} /><MaterialLine r={r} edit={edit} purchase={purchase} /></Fragment>)}<div className="gfoot"><button className="btn link" type="button" onClick={() => addRow(g)}>+ Рядок</button></div></>}
        </div>
      })}
      <div className="tfoot"><div><span className="meta">Разом за кошторисом</span><div className="tot num">{fmt(T.total)}</div></div>
        <div className={'msg ' + (T.incomplete.length ? 'warn' : 'ok')} style={{ margin: 0, alignSelf: 'center' }}>{T.incomplete.length ? 'не враховано ' + T.incomplete.length + ' ' + (T.incomplete.length === 1 ? 'рядок' : 'рядків') + ': ' + T.incomplete.map(x => x.name || 'без назви').join(', ') : 'усі рядки враховано'}</div></div></div>
    <div style={{ marginTop: 10 }}><button className="btn sm" type="button" onClick={() => { const result = addGroup(doc); edit(() => result.doc); setFocus('g-' + result.id + '-name') }}>+ Група</button></div>
    <div className="msg">Без ПДВ, суми кінцеві. Це планові суми, а не підтверджений дохід чи оплата.{legacyHidden ? ' Підсумкові й службові рядки імпорту (' + legacyHidden + ') збережені, але в суму не входять.' : ''}</div>
  </section>
}
function EstimateRow({ g, r, edit, onDelete, catalog, onAddToLibrary }: { g: Group; r: Row; edit: Edit; onDelete: () => void; catalog: Catalog; onAddToLibrary: (name: string) => void }) {
  const a = rowAmount(r), lumpish = r.unit === 'паушально'
  const units = UNITS.includes(r.unit) ? UNITS : [...UNITS, r.unit]
  const set = (field: 'name' | 'qty' | 'unit' | 'price') => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { const value = event.target.value; edit(current => setWorkField(current, r.id, field, value)) }
  return <div className={'trow ' + a.kind} role="row" data-group={g.id}>
    <div className="c-name" role="cell"><input id={'r-' + r.id + '-name'} value={r.name} placeholder="Почніть вводити або оберіть" aria-label="Назва роботи" list="work-catalog" autoComplete="off" onChange={event => { const value = event.target.value, hit = catalog.find(value); edit(current => { const next = setWorkField(current, r.id, 'name', value); return hit?.unit && !r.unit ? setWorkField(next, r.id, 'unit', hit.unit) : next }) }} />{r.name.trim() && !catalog.find(r.name) && <button className="btn link lib-add" type="button" onClick={() => onAddToLibrary(r.name)}>+ у бібліотеку</button>}</div>
    <div className="c-price" role="cell"><span className="c-cap">Ціна</span><input id={'r-' + r.id + '-price'} inputMode="decimal" value={r.price} aria-label="Ціна за одиницю" placeholder="0" onChange={set('price')} /></div>
    <div className="c-qty" role="cell"><span className="c-cap">Кільк.</span><input id={'r-' + r.id + '-qty'} inputMode="decimal" value={r.qty} aria-label="Кількість" placeholder="—" title="Порожньо: ціна за всю роботу" disabled={lumpish} onChange={set('qty')} /></div>
    <div className="c-unit" role="cell"><span className="c-cap">Од.</span><select id={'r-' + r.id + '-unit'} aria-label="Одиниця" value={r.unit} onChange={set('unit')}>{units.map(u => <option key={u} value={u}>{u || '—'}</option>)}</select></div>
    <div className="c-sum num" role="cell">{amountCell(r)}</div>
    <div className="c-x" role="cell"><button className="icon" type="button" aria-label="Видалити рядок" onClick={onDelete}>×</button></div></div>
}
function MaterialLine({ r, edit, purchase }: { r: Row; edit: Edit; purchase: string }) {
  const a = rowAmount(r); if (a.kind === 'blank' || a.kind === 'incomplete') return null
  const m = matOf(r), amt = num(m.amount)
  /* Per-work materials were cancelled (11 Dec): the line shows only for rows that already hold a material sum. */
  if (!(amt > 0) || m.none) return null
  let st: string, cls = ''
  if (m.none) { st = 'без матеріалів'; cls = 'ok' }
  else if (amt > 0 && m.payer === 'we') { st = 'у витратах підрядника'; cls = 'ok' }
  else if (amt > 0 && m.payer === 'customer') { st = 'платить замовник, не входить' }
  else { st = 'уточнити'; cls = 'warn' }
  return <div className="matline" role="row"><span className="ml">Матеріали під цією роботою</span>
    <input id={'m-' + r.id + '-amount'} className="amt" inputMode="decimal" value={m.amount} placeholder="Сума, Kč" aria-label={'Матеріали під роботою «' + r.name + '», сума'} disabled={m.none} onChange={event => { const value = event.target.value; edit(current => setMaterial(current, r.id, 'amount', value, purchase)) }} />
    <select aria-label="Хто платить за матеріали" disabled={m.none} value={m.payer === 'customer' ? 'customer' : 'we'} onChange={event => { const value = event.target.value; edit(current => setMaterial(current, r.id, 'payer', value, purchase)) }}><option value="we">Платить підрядник</option><option value="customer">Платить замовник</option></select>
    <button className="btn link" type="button" onClick={() => edit(current => toggleNoMaterials(current, r.id))}>{m.none ? 'Змінити' : 'Без матеріалів'}</button>
    <span className={'badge ' + cls}>{st}</span></div>
}

/* ---------- costs ---------- */
function CostsCard({ S, R, edit, ui, showToast, setFocus, origin }: { S: ObjectState; R: Readiness; edit: Edit; ui: UiState; showToast: (text: string, undo?: () => void) => void; setFocus: (id: string) => void; origin: ReturnType<typeof toScreenModel>['costOrigin'] }) {
  const C = R.C, legacy = new Set(C.review.map(x => x.rid))
  function del(id: string) {
    const o = origin[id]; if (!o) return
    let undo: ((current: WorkingEstimate) => WorkingEstimate) | null = null
    edit(current => { const result = removeCost(current, o); undo = result.undo; return result.doc })
    showToast('Витрату видалено', () => { const fn = undo; if (fn) edit(fn) })
  }
  const other = C.known - C.matWorks
  return <section className="card" id="sec-costs" data-component="CostsCard"><div className="card-h"><h2>Мої витрати</h2><span className="meta">Додатково до матеріалів під роботами</span></div>
    {CATS.map(k => {
      const grp = S.costs[k], open = !ui.closedCosts[k]
      let we = 0, cnt = 0
      grp.rows.forEach(r => { const a = num(r.amount); if (a > 0 && r.payer === 'we' && !(k === 'materials' && !r.checked)) { we += toCents(a); cnt++ } })
      const empty = grp.rows.length === 0
      const val = cnt > 0 ? fmt(we) : (grp.none ? fmt(0) : '—')
      return <div className="cgroup" id={'cg-' + k} key={k}><div className="chead"><button className="icon" type="button" aria-expanded={open} aria-label="Згорнути або розгорнути" onClick={() => ui.setClosedCosts(previous => ({ ...previous, [k]: open }))}>{open ? '▾' : '▸'}</button><span className="nm">{grp.label}</span>{grp.none ? <span className="badge ok">витрат немає (підтверджено)</span> : empty ? <span className="badge warn">не вказано</span> : null}<span className="sm">{cnt} рядків</span><b className="num">{val}</b></div>
        {open && <>
          {k === 'materials' && <div className="matnote">Тут лише <b>додаткові</b> матеріали, яких немає під роботами в кошторисі. Матеріали під роботами вносяться в самому кошторисі й уже враховані{C.matWorks ? <>: <b>{fmt(C.matWorks)}</b></> : null}. Не вносіть їх удруге.</div>}
          {grp.rows.map(r => <CostRowView key={r.id} r={r} lg={legacy.has(r.id)} o={origin[r.id]} edit={edit} onDelete={() => del(r.id)} />)}
          <div className="gfoot"><button className="btn link" type="button" onClick={() => { let id = ''; edit(current => { const result = addCost(current, k); id = result.id; return result.doc }); window.setTimeout(() => setFocus('c-' + id + '-name'), 0) }}>+ Додати рядок</button>
</div>
        </>}
      </div>
    })}
    <div className="totline">{C.complete
      ? <><span>Прогноз витрат підрядника: <b className="num">{fmt(C.known)}</b></span><span className="sub">матеріали під роботами {fmt(C.matWorks)} · «Мої витрати» {fmt(other)}</span></>
      : <><span>Відомо: <b className="num">{C.known > 0 ? fmt(C.known) : '—'}</b> <span className="badge warn">частина, не повний прогноз</span></span><span className="sub">{C.unknown.length ? 'Уточнити: ' + C.unknown.length + '. ' : ''}{C.review.length ? 'Старих записів на перевірку: ' + C.review.length + '. ' : ''}За бажанням — не блокує надсилання; маржа з’явиться, коли витрати внесено.</span></>}
      {C.customer ? <span>Платить замовник, не входить: <b className="num">{fmt(C.customer)}</b></span> : null}</div>
    <div className="msg">Прогноз = матеріали під роботами (платить підрядник) + витрати тут. Витрати замовника не входять. Прибуток і маржа зʼявляються, коли прогноз повний.</div>
  </section>
}
function CostRowView({ r, lg, o, edit, onDelete }: { r: ObjectState['costs'][CostKey]['rows'][number]; lg: boolean; o: ReturnType<typeof toScreenModel>['costOrigin'][string] | undefined; edit: Edit; onDelete: () => void }) {
  const unk = !(num(r.amount) > 0), linked = o?.kind !== 'section'
  const set = (field: 'name' | 'amount' | 'payer') => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { const value = event.target.value; if (o) edit(current => setCost(current, o, field, value)) }
  return <>
    <div className={'crow' + (unk ? ' unk' : '') + (lg ? ' leg' : '')}><div className="cn"><input id={'c-' + r.id + '-name'} value={r.name} placeholder="Назва витрати" aria-label="Назва витрати" readOnly={linked} title={linked ? 'Сума з рядка кошторису або прогнозу; назва формується автоматично.' : undefined} onChange={set('name')} /></div>
      <div className="ca"><input className="amt" id={'c-' + r.id + '-amount'} inputMode="decimal" value={r.amount} placeholder="0" aria-label="Сума, Kč" onChange={set('amount')} /></div>
      <div className="cp"><div className="cp-wrap"><select aria-label="Хто платить" value={r.payer === 'customer' ? 'customer' : 'we'} disabled={linked} onChange={set('payer')}><option value="we">Платить підрядник</option><option value="customer">Платить замовник</option></select></div></div>
      <div className="cx"><button className="icon" type="button" aria-label="Видалити витрату" onClick={onDelete}>×</button></div></div>
    {lg && <div className="legnote"><span>⚠ Не враховано в прогнозі: можливий дубль матеріалів під роботами.</span><button className="btn sm" type="button" onClick={onDelete}>Видалити дубль</button></div>}
  </>
}

/* ---------- price / margin, summary ---------- */
function PriceCard({ S, R, doc, edit, takePrice, go, locked }: { S: ObjectState; R: Readiness; doc: WorkingEstimate; edit: Edit; takePrice: () => void; go: (id: string) => void; locked: boolean }) {
  const T = R.T, F = R.C, Pn = num(S.price), Pc = Pn > 0 ? toCents(Pn) : 0, M = marginCalc(Pc, F, S.target)
  const diff = Pc > 0 && T.total > 0 && Pc !== T.total ? Pc - T.total : 0, bud = num(S.project.budget)
  const nU = F.unknown.length + F.review.length, first = F.unknown[0] || F.review[0]
  let right: React.ReactNode
  if (M.state === 'noPrice') right = <div className="empty">Вкажіть договірну ціну, щоб побачити маржу.</div>
  else if (M.state === 'noCosts') right = <div className="empty">Даних про витрати ще немає, тому маржа не рахується (без витрат вона була б хибні 100 %). <button className="btn link" type="button" onClick={() => go(first ? first.id : 'sec-costs')}>Що уточнити</button></div>
  else if (M.state === 'partial') right = <><div className="tiles"><div className="tile warn"><small>Маржа (не підтверджена)</small><b className="num">до {pct(M.maxM)}</b></div>
      <div className="tile"><small>Відомі витрати (частина)</small><b className="num">{fmt(M.known)}</b></div>
      <div className="tile"><small>Макс. витрати для цілі {S.target} %</small><b className="num">{fmt(M.cmax)}</b></div>
      <div className={'tile ' + (M.room < 0 ? 'bad' : 'ok')}><small>{M.room < 0 ? 'Вже понад межу цілі' : 'Ще можна на невідоме'}</small><b className="num">{fmt(Math.abs(M.room))}</b></div></div>
    <div className="note warn"><span>⚠</span><span>Прогноз витрат неповний: уточнити {nU}. Прибуток не підтверджений, маржа лише верхня межа. {first && <button className="btn link" type="button" onClick={() => go(first.id)}>Що уточнити</button>}</span></div></>
  else {
    const cls = M.status, width = Math.max(0, Math.min(100, M.m / 40 * 100)), mark = S.target / 40 * 100
    right = <><div className="tiles"><div className={'tile ' + cls}><small>Маржа</small><b className="num">{pct(M.m)}</b></div>
      <div className="tile"><small>Прибуток (ціна − витрати)</small><b className="num">{fmt(M.profit)}</b></div>
      <div className="tile"><small>Макс. витрати для цілі {S.target} %</small><b className="num">{fmt(M.cmax)}</b></div>
      <div className={'tile ' + (M.reserve < 0 ? cls : 'ok')}><small>{M.reserve < 0 ? 'Перевитрата до цілі' : 'Резерв до цілі'}</small><b className="num">{fmt(Math.abs(M.reserve))}</b></div></div>
      <div className="meter" aria-hidden="true"><i className={'fill ' + cls} style={{ width: width + '%' }}></i><b className="mark" style={{ left: mark + '%' }}></b></div><div className="meter-l"><span>0 %</span><span>ціль {S.target} %</span><span>40 %</span></div>
      <div className={'note ' + (cls === 'ok' ? 'ok' : cls)}><span>{cls === 'ok' ? '✓' : '⚠'}</span><span>{cls === 'ok' ? 'Маржа досягає цілі.' : 'Маржа нижче цілі на ' + pct(S.target - M.m) + '. Зменшіть витрати на ' + fmt(Math.abs(M.reserve)) + ' або підніміть ціну.'}</span></div></>
  }
  return <section className="card" id="sec-price" data-component="ContractPriceMarginCard"><div className="card-h"><h2>Договірна ціна та маржа</h2><span className="meta">Маржа = (ціна − витрати) ÷ ціна</span></div><div className="pm"><div>
    <div className="field"><label htmlFor="f-price">Договірна ціна, Kč</label><input id="f-price" className="num" inputMode="decimal" value={doc.contractPrice} placeholder="Вкажіть ціну" readOnly={locked} aria-readonly={locked} onChange={event => { if (locked) return; const value = event.target.value; edit(current => setPrice(current, value)) }} /><div className="msg">{locked ? 'Ціну зафіксовано у кошторисі v' + S.version.n + '. Щоб змінити — «Нова версія» в блоці надсилання.' : 'Без ПДВ, ціна кінцева.'}</div></div>
    {T.total > 0 && !locked && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}><button className="btn sm" type="button" onClick={takePrice}>Взяти з кошторису ({fmt(T.total)})</button></div>}
    {diff ? <div className={'msg ' + (diff < 0 ? 'warn' : 'ok')}>{diff < 0 ? 'Знижка до кошторису: ' : 'Надбавка до кошторису: '}{fmt(Math.abs(diff))}</div> : null}
    {Pc > 0 && bud > 0 && Pc > toCents(bud) && <div className="note warn"><span>⚠</span><span>Ціна вища за бюджет замовника на {fmt(Pc - toCents(bud))}. Підготуйте обґрунтування.</span></div>}
    <div className="msg" style={{ marginTop: 14 }}>Цільова маржа: {S.target} %</div>
  </div><div>{right}</div></div></section>
}
function SummaryCard({ S, R }: { S: ObjectState; R: Readiness }) {
  const T = R.T, F = R.C, Pn = num(S.price), Pc = Pn > 0 ? toCents(Pn) : 0, M = marginCalc(Pc, F, S.target), bud = num(S.project.budget)
  const row = (a: string, b: string, sub: string) => <Fragment key={a}><div>{a}{sub && <span className="sub">{sub}</span>}</div><div className="num">{b}</div></Fragment>
  return <section className="card" id="sec-summary" data-component="FinancialSummaryCard"><div className="card-h"><h2>Фінансовий підсумок</h2></div><div className="kv">
    {row('Разом за кошторисом', fmt(T.total), 'сума рядків')}
    {row('Договірна ціна', Pc > 0 ? fmt(Pc) : '—', 'без ПДВ')}
    {row('Прогноз витрат', F.complete ? fmt(F.known) : (F.known > 0 ? fmt(F.known) + ' (частково)' : '—'), F.complete ? 'платить підрядник' : 'неповний, уточнити ' + (F.unknown.length + F.review.length))}
    {row('Прибуток', M.state === 'ok' ? fmt(M.profit) : '—', M.state === 'ok' ? 'ціна − витрати' : 'потрібен повний прогноз витрат')}
    {row('Маржа', M.state === 'ok' ? pct(M.m) : (M.state === 'partial' ? 'до ' + pct(M.maxM) : '—'), M.state === 'partial' ? 'не підтверджена, лише верхня межа' : 'ціль ' + S.target + ' %')}
    {row('Бюджет замовника', bud > 0 ? fmt(toCents(bud)) : '—', 'орієнтир замовника, не ціна договору')}
    {row('Запас до бюджету', (bud > 0 && Pc > 0) ? fmt(toCents(bud) - Pc) : ((bud > 0 && T.total > 0) ? fmt(toCents(bud) - T.total) + ' (за кошторисом)' : '—'), 'бюджет − ціна договору')}
  </div><div className="msg">Кошторисні суми не є підтвердженим доходом або оплатою. Реальні надходження з'являться після рахунків.</div></section>
}

/* ---------- send, start, invoices ---------- */
function Req({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <div className="ck" style={{ gridTemplateColumns: '1fr' }}><span style={{ display: 'flex', gap: 9, padding: '4px 0' }}><span style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid ' + (ok ? 'var(--ok)' : 'var(--line)'), background: ok ? 'var(--ok)' : 'transparent', flex: 'none', marginTop: 3 }}></span><span>{children}</span></span></div>
}
type Run = (action: 'send' | 'approve' | 'reject' | 'reopen' | 'start' | 'finish', ok: string) => Promise<void>
const STATUS_UA = { draft: 'чернетка', sent: 'надіслано', approved: 'погоджено', rejected: 'відхилено' } as const
function SendCard({ S, R, busy, invoices, run }: { S: ObjectState; R: Readiness; busy: boolean; invoices: Invoice[]; run: Run }) {
  const c = R.c, gate = c[1].ok && c[2].ok && c[3].ok && c[5].ok, missing: string[] = []
  if (!c[1].ok || !c[2].ok) missing.push('повний кошторис'); if (!c[3].ok) missing.push('контакт замовника'); if (!c[5].ok) missing.push('договірна ціна')
  const Pn = num(S.price), Pc = Pn > 0 ? toCents(Pn) : 0, M = marginCalc(Pc, R.C, S.target), bud = num(S.project.budget)
  const st = S.version.status, hasInvoices = invoices.some(i => i.status !== 'cancelled')
  return <section className="card" id="sec-send" data-component="SendCard"><div className="card-h"><h2>Кошторис для замовника</h2><span className="meta">v{S.version.n} · {STATUS_UA[st]}{S.version.sentAt ? ' · ' + fmtDate(S.version.sentAt.slice(0, 10)) : ''}</span></div>
    {(st === 'draft' || st === 'rejected') && <>
      <Req ok={c[1].ok && c[2].ok}>Кошторис заповнений, усі рядки враховані</Req><Req ok={c[3].ok}>Є контакт замовника</Req><Req ok={c[5].ok}>Вказана договірна ціна</Req><Req ok={c[4].ok}>Прогноз витрат повний <span className="hint">· бажано</span></Req>
      {st === 'rejected' && <div className="note warn"><span>⚠</span><span>Замовник відхилив v{S.version.n}. Внесіть правки — наступне надсилання створить v{S.version.n + 1}.</span></div>}
      {M.state === 'ok' && M.status !== 'ok' && <div className="note warn"><span>⚠</span><span>Маржа {pct(M.m)} нижче цілі {S.target} %. Надсилання не блокується, але перегляньте ціну або витрати.</span></div>}
      {Pc > 0 && bud > 0 && Pc > toCents(bud) && <div className="note warn"><span>⚠</span><span>Ціна вища за бюджет замовника на {fmt(Pc - toCents(bud))}. Підготуйте розмову про збільшення бюджету.</span></div>}
      <div className="btn-row"><button className="btn primary" type="button" disabled={!gate || busy} onClick={() => void run('send', 'Кошторис позначено надісланим')}>Позначити: надіслано v{st === 'rejected' ? S.version.n + 1 : S.version.n}</button>
        <span className="msg" style={{ margin: 0 }}>{gate ? 'Ціна фіксується в цій версії.' : 'Не вистачає: ' + missing.join(', ') + '.'}</span></div>
    </>}
    {st === 'sent' && <><div className="note"><span>✉</span><span>Чекаємо рішення замовника. Коли відповість — позначте тут.</span></div>
      <div className="btn-row"><button className="btn primary" type="button" disabled={busy} onClick={() => void run('approve', 'Позначено: замовник погодив')}>Замовник погодив</button>
        <button className="btn" type="button" disabled={busy} onClick={() => void run('reject', 'Позначено: замовник відхилив')}>Відхилив</button>
        <button className="btn link" type="button" disabled={busy} onClick={() => void run('reopen', 'Відкрито нову версію для правок')}>Нова версія</button></div></>}
    {st === 'approved' && <><div className="note ok"><span>✓</span><span>Погоджено{S.version.sentAt ? '' : ''}. Ціна договору зафіксована: {fmt(Pc)}.</span></div>
      {!S.started && <div className="btn-row"><button className="btn link" type="button" disabled={busy || hasInvoices} title={hasInvoices ? 'Спершу скасуйте виставлені рахунки.' : undefined} onClick={() => void run('reopen', 'Відкрито нову версію для правок')}>Змінити ціну (нова версія)</button></div>}</>}
  </section>
}
function StartCard({ S, busy, finished, run }: { S: ObjectState; R: Readiness; busy: boolean; finished: boolean; run: Run }) {
  const p = S.project
  return <section className="card" id="sec-start" data-component="StartWorkCard"><div className="card-h"><h2>Роботи</h2><span className="meta">{finished ? 'завершено' : S.started ? 'в роботі' : 'не почато'}</span></div>
    <div className="kv"><div>Початок</div><div>{fmtDate(p.start) || '—'}</div><div>Завершення</div><div>{fmtDate(p.end) || '—'}</div></div>
    <div className="msg">Дати змінюються у відомостях про об'єкт. Людей на дні призначають у розділі «Бригада і графік».</div>
    <div className="btn-row">{!S.started && <button className="btn primary" type="button" disabled={busy || !S.approved} onClick={() => void run('start', 'Роботи почато')}>Почати роботу</button>}
      {S.started && !finished && <button className="btn primary" type="button" disabled={busy} onClick={() => void run('finish', 'Роботи завершено')}>Роботи завершено</button>}
      {!S.approved && <span className="msg" style={{ margin: 0 }}>Спершу замовник має погодити кошторис.</span>}</div>
  </section>
}
const KIND_UA: Record<InvoiceKind, string> = { advance: 'Аванс', progress: 'Проміжний', final: 'Фінальний' }
function InvoicesCard({ S, lc, contractCents, showToast }: { S: ObjectState; lc: ReturnType<typeof useLifecycle>; contractCents: number; showToast: (text: string) => void }) {
  const [kind, setKind] = useState<InvoiceKind>('advance')
  const [amount, setAmount] = useState('')
  const [due, setDue] = useState('14')
  const [paidOn, setPaidOn] = useState<Record<string, string>>({})
  if (!S.approved) return <section className="card" id="sec-invoices" data-component="InvoicesCard"><div className="card-h"><h2>Рахунки й гроші</h2></div><div className="empty">Рахунки відкриються після погодження кошторису.</div></section>
  const T = invoiceTotals(lc.invoices, contractCents), today = new Date().toISOString().slice(0, 10)
  const amountCents = kind === 'final' ? T.left : toCents(num(amount))
  const valid = T.left > 0 && !T.hasFinal && amountCents > 0 && amountCents <= T.left && Number(due) >= 0 && Number(due) <= 90
  async function issue() {
    try { const inv = await lc.issue(kind, kind === 'final' ? null : amountCents, '', Number(due)); setAmount(''); showToast('Виставлено ' + inv.number + ' на ' + fmt(inv.amount_cents)) } catch (error) { showToast(lifecycleError(error)) }
  }
  async function mark(inv: Invoice, action: 'paid' | 'unpaid' | 'cancel') {
    try { await lc.setInvoice(inv.id, action, action === 'paid' ? (paidOn[inv.id] || today) : null); showToast(action === 'paid' ? inv.number + ': оплачено' : action === 'cancel' ? inv.number + ' скасовано' : inv.number + ': знову очікує оплату') } catch (error) { showToast(lifecycleError(error)) }
  }
  function pdf(inv: Invoice) {
    if (invoiceDocKind(inv) === 'blocked') { showToast('Ви платник ПДВ (або статус не вказано): податкову фактуру зі ставкою ПДВ узгодьте з бухгалтером. Аванс друкується як «Výzva k platbě».'); return }
    try { printInvoice(inv) } catch { showToast('Не вдалося відкрити друк. Дозвольте спливні вікна й спробуйте ще раз.') }
  }
  const presets = [[30, 'Аванс 30 %'], [40, 'Аванс 40 %'], [50, '50 %']] as const
  return <section className="card" id="sec-invoices" data-component="InvoicesCard"><div className="card-h"><h2>Рахунки й гроші</h2><span className="meta">договір {fmt(contractCents)}</span></div>
    <div className="tiles3"><div className="tile ok"><small>Отримано</small><b className="num">{fmt(T.paid)}</b></div><div className={'tile ' + (T.overdue.length ? 'bad' : '')}><small>Очікуємо{T.overdue.length ? ' · прострочено ' + T.overdue.length : ''}</small><b className="num">{fmt(T.open)}</b></div><div className="tile"><small>Ще не виставлено</small><b className="num">{fmt(T.left)}</b></div></div>
    {lc.invoices.length > 0 && <div className="scroll-x"><table className="inv"><thead><tr><th>№</th><th>Вид</th><th className="r">Сума</th><th>Строк</th><th>Стан</th><th></th></tr></thead><tbody>{lc.invoices.map(inv => {
      const late = inv.status === 'issued' && inv.due_on < today
      return <tr key={inv.id} className={inv.status === 'cancelled' ? 'muted' : ''}><td>{inv.number}</td><td>{KIND_UA[inv.kind]}</td><td className="num">{czk(inv.amount_cents)}</td><td>{czDate(inv.due_on)}</td>
        <td>{inv.status === 'paid' ? <span className="badge ok">оплачено {czDate(inv.paid_on)}</span> : inv.status === 'cancelled' ? <span className="badge">скасовано</span> : <span className={'badge ' + (late ? 'bad' : 'warn')}>{late ? 'прострочено' : 'очікує'}</span>}</td>
        <td className="inv-acts">{inv.status !== 'cancelled' && <button className="btn sm" type="button" onClick={() => pdf(inv)}>PDF</button>}
          {inv.status === 'issued' && <><input type="date" aria-label={'Дата оплати ' + inv.number} value={paidOn[inv.id] ?? today} min={inv.issued_on} max={today} onChange={event => { const value = event.target.value; setPaidOn(previous => ({ ...previous, [inv.id]: value })) }} /><button className="btn sm primary" type="button" disabled={lc.busy} onClick={() => void mark(inv, 'paid')}>Оплачено</button><button className="btn link" type="button" disabled={lc.busy} onClick={() => void mark(inv, 'cancel')}>Скасувати</button></>}
          {inv.status === 'paid' && <button className="btn link" type="button" disabled={lc.busy} onClick={() => void mark(inv, 'unpaid')}>Не оплачено</button>}</td></tr>
    })}</tbody></table></div>}
    {T.left > 0 && !T.hasFinal ? <div className="inv-new"><div className="seg" role="radiogroup" aria-label="Вид рахунку">{(['advance', 'progress', 'final'] as InvoiceKind[]).map(k => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{KIND_UA[k]}</button>)}</div>
      {kind !== 'final' ? <div className="field"><label htmlFor="f-inv-amount">Сума, Kč</label><input id="f-inv-amount" className="num" inputMode="decimal" value={amount} placeholder="0" onChange={event => setAmount(event.target.value)} />
        <div className="chips">{presets.map(([p, label]) => <button key={p} type="button" className="btn sm" onClick={() => setAmount(String(Math.min(T.left, Math.round(contractCents * p / 100)) / 100))}>{label}</button>)}</div></div>
        : <div className="msg">Фінальний рахунок = весь невиставлений залишок: <b>{fmt(T.left)}</b>.</div>}
      <div className="field"><label htmlFor="f-inv-due">Строк оплати, днів</label><input id="f-inv-due" inputMode="numeric" value={due} onChange={event => setDue(event.target.value.replace(/\D/g, ''))} /></div>
      {amountCents > T.left && <div className="msg bad">Більше за залишок {fmt(T.left)}.</div>}
      <div className="btn-row"><button className="btn primary" type="button" disabled={!valid || lc.busy} onClick={() => void issue()}>Виставити {kind === 'final' ? 'фінальний' : ''} рахунок {amountCents > 0 ? fmt(amountCents) : ''}</button></div></div>
      : <div className="note ok"><span>✓</span><span>Уся сума договору виставлена.</span></div>}
    {lc.status === 'error' && <div className="msg bad" role="alert">Не вдалося завантажити рахунки. Оновіть сторінку.</div>}
    <div className="msg">Номер, змінний символ і реквізити фіксуються в момент виставлення. PDF: кнопка відкриває друк → «Зберегти як PDF».</div>
  </section>
}

/* ---------- assistant drawer ---------- */
function Drawer({ n, S, R, saved, dirty, lang, setLang, chat, chatText, setChatText, sendChat, close, openDrawer, go, startTour }: { n: number; S: ObjectState; R: Readiness; saved: ObjectState; dirty: boolean; lang: Lang; setLang: (lang: Lang) => void; chat: ChatMsg[]; chatText: string; setChatText: (value: string) => void; sendChat: (q?: string) => void; close: () => void; openDrawer: (n: number) => void; go: (id: string) => void; startTour: (id: string) => void }) {
  const cz = lang === 'cz', L = (u: string, c: string) => cz ? c : u
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.querySelector<HTMLElement>('.x')?.focus() }, [n])
  const langSeg = <div className="seg lang" role="radiogroup" aria-label={L('Мова підказок', 'Jazyk nápovědy')}>{([['ua', 'UA'], ['cz', 'CZ']] as const).map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={lang === v} onClick={() => setLang(v)}>{l}</button>)}</div>
  const head = <button className="icon x" type="button" aria-label={L('Закрити', 'Zavřít')} onClick={close}>×</button>
  const ai = <div className="note"><span>ℹ</span><span>{L('Помічник нічого не змінює в даних: лише пояснює й веде до потрібного поля. Відповіді складені з цифр вашого об\'єкта за фіксованими правилами; модель не викликається.', 'Asistent nic nemění v datech: jen vysvětluje a vede k poli. Odpovědi vznikají z čísel vaší zakázky podle pevných pravidel; model se nevolá.')}</span></div>
  const privacy = <div className="msg">{L('Помічникові передаються: ID об\'єкта, номер і статус перевірки, підсумки. Імена, контакти й платіжні дані не передаються.', 'Asistentovi se předává: ID zakázky, číslo a stav kontroly, součty. Jména, kontakty a platební údaje se nepředávají.')}</div>
  const av = <img className="av" src={checkIcon} alt="" width={38} height={38} />
  const brief = <OwnerBriefView S={saved} lang={lang} dirty={dirty} go={go} />
  if (!n) {
    const cur = R.stages.filter(x => x.cur)[0], notes = assistantNotes(S, R)
    return <div className="drawer" role="dialog" aria-label={L('Помічник', 'Asistent')} data-component="AssistantDrawer" ref={ref}>{head}<div className="dr-h">{av}<h3>{L('Помічник', 'Asistent')}</h3></div>{langSeg}
      <p style={{ marginTop: 12 }}>{L('Бачу ваш об\'єкт: що не зведено, де ризик, що робити далі. Рішення завжди за вами.', 'Vidím vaši zakázku: co nesedí, kde je riziko, co dál. Rozhodnutí je vždy na vás.')}</p>
      {cur && <div className="note"><span>●</span><span>{L('Поточний етап: ', 'Aktuální etapa: ')}{cur.id}. {cz ? STAGE_CZ[cur.id] : cur.name}</span></div>}
      {notes.length ? <><h4>🔔 Зауваження помічника ({notes.length})</h4><ul className="notes">{notes.map((x, i) => <li key={i} className={x.sev}><span>{x.t}</span><button className="btn link" type="button" onClick={() => go(x.go)}>Перейти</button></li>)}</ul></> : <div className="note ok"><span>✓</span><span>Зауважень немає.</span></div>}
      <Chat S={S} R={R} chat={chat} chatText={chatText} setChatText={setChatText} sendChat={sendChat} go={go} startTour={startTour} />
      <h4>Провести мене</h4><div className="chips">{TOURS.map(x => <button key={x.id} className="chip" type="button" onClick={() => startTour(x.id)}>{x.t}</button>)}</div>
      {brief}
      <h4>{L('Перевірки', 'Kontroly')}</h4><div className="qlist">{[1, 2, 3, 4, 5, 6, 7].map(k => { const ok = R.c[k].ok; return <button key={k} className="qrow" type="button" onClick={() => openDrawer(k)}><span className={'dot' + (ok ? ' ok' : '')}></span><span>{k}. {HELP[k][lang].t}</span><small>{ok ? L('виконано', 'hotovo') : L('не завершено', 'nedokončeno')}</small></button> })}</div>
      {ai}{privacy}</div>
  }
  const h = HELP[n][lang], c = R.c[n]
  return <div className="drawer" role="dialog" aria-label={L('Підказка помічника', 'Nápověda asistenta')} data-component="AssistantDrawer" ref={ref}>{head}
    <div className="dr-h">{av}<div><h3>{n}. {h.t}</h3><div className="msg" style={{ margin: 0 }}>{L('Перевірка ', 'Kontrola ')}{n} / 7</div></div></div>{langSeg}
    <div className={'note ' + (c.ok ? 'ok' : 'warn')} style={{ marginTop: 12 }}><span>{c.ok ? '✓' : '●'}</span><span>{L('Зараз: ', 'Nyní: ')}{c.ok ? L('виконано', 'hotovo') : L('не завершено', 'nedokončeno')}{cz ? '' : ' · ' + c.detail}</span></div>
    <h4>{L('Що це', 'Co to je')}</h4><p>{h.what}</p><h4>{L('Що ввести', 'Co zadat')}</h4><p>{h.enter}</p><h4>{L('Де натиснути', 'Kde kliknout')}</h4><p>{h.click}</p>
    <div style={{ marginTop: 8 }}><button className="btn sm" type="button" onClick={() => go(HELP[n].show)}>{L('Показати де', 'Ukázat kde')}</button></div>
    <h4>{L('Що видно з ваших даних', 'Co je vidět z vašich dat')}</h4><ul className="facts">{facts(n, R, lang, S).map((x, i) => <li key={i}>{x}</li>)}</ul>{(n === 4 || n === 5) && brief}
    <h4>{L('Що далі', 'Co dál')}</h4><p>{h.next}</p>{h.limit && <div className="note warn"><span>⚠</span><span>{h.limit}</span></div>}
    {ai}{privacy}<div style={{ marginTop: 12 }}><button className="btn link" type="button" onClick={() => openDrawer(0)}>← {L('Усі перевірки', 'Všechny kontroly')}</button></div></div>
}
function OwnerBriefView({ S, lang, dirty, go }: { S: ObjectState; lang: Lang; dirty: boolean; go: (id: string) => void }) {
  const cz = lang === 'cz', L = (u: string, c: string) => cz ? c : u
  const text = ownerBriefText(ownerBrief(S), lang)
  const list = (items: string[]) => <ul className="facts">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
  return <div className="brief" data-component="OwnerBrief"><h4>{L('Аналіз для рішення', 'Analýza pro rozhodnutí')}</h4>
    {dirty && <div className="note warn"><span>⚠</span><span>{L('Аналіз за збереженими даними. Є незбережені зміни: натисніть «Зберегти», щоб вони потрапили в аналіз.', 'Analýza vychází z uložených dat. Jsou neuložené změny: stiskněte „Uložit“, aby se do analýzy dostaly.')}</span></div>}
    <div className="bk">{L('Чи вкладаємось', 'Vejdeme se')}</div>{list(text.verdict)}
    <div className="bk">{L('Скільки лишається', 'Kolik zbývá')}</div>{list(text.room)}
    <div className="bk">{L('Відомо', 'Známo')}</div>{list(text.known)}
    <div className="bk">{L('Треба уточнити', 'Je třeba upřesnit')}</div>{list(text.clar)}
    <div className="decision"><small>{L('Одне рішення зараз', 'Jedno rozhodnutí teď')}</small><b>{text.decision}</b><button className="btn primary sm" type="button" onClick={() => go(text.go)}>{L('Перейти', 'Přejít')}</button></div></div>
}
/* Portfolio chips («Які ставби не оплачено?», «Де є плитка?») are left out: no tenant-scoped search or payment data (BLOCKED). */
const CHAT_CHIPS = ['Чи вкладаємось у бюджет?', 'Що треба уточнити?', 'Оптимізувати витрати', 'Перевірити ризики', 'Що робити далі?', 'Покажи, як скласти кошторис']
function Chat({ S, R, chat, chatText, setChatText, sendChat, go, startTour }: { S: ObjectState; R: Readiness; chat: ChatMsg[]; chatText: string; setChatText: (value: string) => void; sendChat: (q?: string) => void; go: (id: string) => void; startTour: (id: string) => void }) {
  const end = useRef<HTMLSpanElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [chat.length])
  const ns = assistantNotes(S, R)
  const msgs: ChatMsg[] = chat.length ? chat : [{ who: 'ai', html: 'Вітаю. ' + (ns.length ? 'Я бачу зауважень: ' + ns.length + '. Найважливіше: ' + escText(ns[0].t) + '.' : 'Зауважень немає.') + ' Можу відповісти на питання про додаток, знайти щось у вашому об\'єкті або провести крок за кроком.', go: ns.length ? ns[0].go : null }]
  return <><h4>Чат з помічником</h4><div className="chatlog" aria-live="polite">{msgs.map((m, i) => m.who === 'me' ? <div key={i} className="cm me">{m.text}</div> : <div key={i} className="cm ai"><span dangerouslySetInnerHTML={{ __html: m.html }} />
      {m.go && <div><button className="btn link" type="button" onClick={() => go(m.go!)}>Показати на екрані</button></div>}
      {m.tour && <div><button className="btn link" type="button" onClick={() => startTour(m.tour!)}>Провести мене крок за кроком</button></div>}
      {m.tours && <div className="chips">{m.tours.map(t => <button key={t.id} className="chip" type="button" onClick={() => startTour(t.id)}>{t.t}</button>)}</div>}
      {m.chips && m.chips.length > 0 && <div className="chips">{m.chips.map(c => <button key={c} className="chip" type="button" onClick={() => sendChat(c)}>{c}</button>)}</div>}
      {m.support && <div><button className="btn link" type="button" disabled title={BLOCKED.support}>Передати питання підтримці</button> <span className="msg">({BLOCKED.support})</span></div>}
    </div>)}<span ref={end}></span></div>
    <div className="chips">{CHAT_CHIPS.map(q => <button key={q} className="chip" type="button" onClick={() => sendChat(q)}>{q}</button>)}</div>
    <div className="chatin"><input id="chat-in" value={chatText} placeholder="Запитайте про додаток або свій об'єкт" autoComplete="off" aria-label="Питання помічникові" onChange={event => setChatText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); sendChat() } }} /><button className="btn primary sm" type="button" onClick={() => sendChat()}>Надіслати</button></div>
    <div className="msg">Відповіді базуються на довідці додатка й цифрах вашого об'єкта. Ідеї для перевірки, не вказівки; рішення за вами.</div></>
}
function escText(s: string) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]) }

/* ---------- guided tour ---------- */
function TourOverlay({ tour, setTour, onDone }: { tour: { id: string; i: number; fresh: boolean }; setTour: (value: { id: string; i: number; fresh: boolean } | null) => void; onDone: () => void }) {
  const tu = TOURS.find(x => x.id === tour.id)!, st = tu.steps[tour.i], last = tour.i === tu.steps.length - 1
  const spot = useRef<HTMLDivElement>(null), pop = useRef<HTMLDivElement>(null)
  const position = useCallback(() => {
    const sp = spot.current, pp = pop.current; if (!sp || !pp) return
    const el = document.querySelector(st.sel) ?? (st.alt ? document.querySelector(st.alt) : null)
    if (!el) { sp.style.display = 'none'; pp.style.left = '50%'; pp.style.top = '35%'; pp.style.transform = 'translateX(-50%)'; return }
    const r = el.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight
    sp.style.display = 'block'; sp.style.left = (r.left - 6) + 'px'; sp.style.top = (r.top - 6) + 'px'; sp.style.width = (r.width + 12) + 'px'; sp.style.height = (r.height + 12) + 'px'
    const ph = pp.offsetHeight, pw = pp.offsetWidth; let top = r.bottom + 14; if (top + ph > vh - 8) top = r.top - ph - 14; if (top < 8) top = Math.max(8, vh - ph - 16)
    pp.style.transform = 'none'; pp.style.top = top + 'px'; pp.style.left = Math.min(Math.max(8, r.left), Math.max(8, vw - pw - 8)) + 'px'
  }, [st])
  useLayoutEffect(() => {
    if (tour.fresh) { const el = document.querySelector(st.sel) ?? (st.alt ? document.querySelector(st.alt) : null); el?.scrollIntoView({ block: 'center' }) }
    position(); pop.current?.querySelector<HTMLElement>('.btn.primary')?.focus()
    window.addEventListener('resize', position); window.addEventListener('scroll', position, { passive: true })
    return () => { window.removeEventListener('resize', position); window.removeEventListener('scroll', position) }
  }, [tour, st, position])
  return <><div className="tspot" ref={spot}></div><div className="tpop" ref={pop} role="dialog" aria-label={'Підказка: ' + tu.t}><small>{tu.t} · крок {tour.i + 1} з {tu.steps.length}</small><b>{st.t}</b><p>{st.d}</p>
    <div className="trow2"><button className="btn sm" type="button" disabled={!tour.i} onClick={() => setTour({ ...tour, i: tour.i - 1, fresh: true })}>Назад</button><button className="btn primary sm" type="button" onClick={() => { if (last) { setTour(null); onDone() } else setTour({ ...tour, i: tour.i + 1, fresh: true }) }}>{last ? 'Готово' : 'Далі'}</button><button className="btn link" type="button" onClick={() => setTour(null)}>Закрити</button></div></div></>
}

