import { objectUserTerms, translateObjectCopy } from '../../domain/i18n/objectCopy'
import { useT } from '../../shared/i18n/useT'
import { useEffect, useRef, useState } from 'react'
import { nextAction, type ObjectState, type Readiness } from '../../domain/objectScreen'

function TitleInput({ language, value, onRename }: { language: 'ua' | 'cz'; value: string; onRename: (name: string) => void }) {
  const t = useT(language)
  const [text, setText] = useState(value) /* remounted by key when the saved name changes */
  const commit = () => { const clean = text.trim(); if (!clean) { setText(value); return } if (clean !== value) onRename(clean) }
  return <input id="f-name" className="title-input" value={text} aria-label={t("Назва об'єкта")} autoComplete="off" maxLength={200} onChange={event => setText(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { setText(value); event.currentTarget.blur() } }} />
}

export function Header({ language, S, R, dirty, status, savedAt, menu, menuRef, canDelete, onBack, onSave, onMenu, onAskDelete, view, onView, onRename }: { language: 'ua' | 'cz'; S: ObjectState; R: Readiness; dirty: boolean; status: string; savedAt: Date | null; menu: boolean; menuRef: React.RefObject<HTMLDivElement | null>; canDelete: boolean; onBack: () => void; onSave: () => void; onMenu: () => void; onAskDelete: () => void; view: number; onView: (v: number) => void; onRename: (name: string) => void }) {
  const t = useT(language)
  const vs = S.version.status
  return <header className="top" data-component="ObjectHeader">
    <div className="top-row">
      <button className="back" type="button" onClick={onBack}>← {t("Об'єкти")}</button>
      <div className="title-wrap"><TitleInput language={language} key={S.project.name} value={S.project.name} onRename={onRename} /></div>
      <span className={'pill ' + (vs === 'draft' ? 'muted' : vs === 'rejected' ? 'bad' : 'info')}>{t('Кошторис v' + S.version.n + ' · ' + ({ draft: 'чернетка', sent: 'надіслано', approved: 'погоджено', rejected: 'відхилено' })[vs])}</span>
      {status === 'error' ? <button className="pill bad" type="button" onClick={onSave}>{t("Не збережено · повторити")}</button> : status === 'conflict' ? <span className="pill bad" role="alert">{t("Змінено в іншому вікні · оновіть сторінку")}</span> : status === 'saving' || dirty ? <span className="pill warn" role="status">{t("Зберігаю…")}</span> : <span className="pill" role="status">{t("Збережено")}{savedAt ? ' · ' + savedAt.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }) : ''}</span>}
      <div className="menu" ref={menuRef}><button className="icon" type="button" aria-haspopup="menu" aria-expanded={menu} aria-label={t("Інші дії")} onClick={onMenu}>⋯</button>
        {menu && <div className="pop" role="menu"><button role="menuitem" className="danger" type="button" disabled={!canDelete} title={canDelete ? undefined : t('Видалити можна лише чернетку своєї компанії.')} onClick={onAskDelete}>{t("Видалити об'єкт…")}</button></div>}</div>
    </div>
    <div className="subline">{S.project.customer || t('Клієнт не вказаний')} · {S.project.address || t('адреса не вказана')}</div>
    <ol className="rail" data-component="StageRail" aria-label={t("Шлях об'єкта")}>{R.stages.map(st => {
      const sm = st.done ? 'готово' : st.cur ? 'зараз' : ''
      return <li key={st.id}><button className={'stage' + (st.done ? ' done' : '') + (st.id === view ? ' cur' : '') + (st.lock ? ' lock' : '')} type="button" aria-current={st.id === view ? 'step' : undefined} onClick={() => onView(st.id)}><span className="ix">{st.done ? '✓' : st.id}</span><span><b>{t(st.name)}</b>{sm && <small>{t(sm)}</small>}</span></button></li>
    })}</ol>
  </header>
}

type TgMain = { initData?: string; MainButton?: { setText: (t: string) => void; show: () => void; hide: () => void; onClick: (f: () => void) => void; offClick: (f: () => void) => void } }

export function NextBar({ language, S, R, go, takePrice, approve }: { language: 'ua' | 'cz'; S: ObjectState; R: Readiness; go: (id: string) => void; takePrice: () => void; approve: () => void }) {
  const t = useT(language)
  const n = nextAction(S, R)
  const click = () => { if (n.act === 'takePrice') takePrice(); else if (n.act === 'approve') approve(); else if (n.act === 'newVersion') go('sec-send'); else if (n.act === 'invNext') go('sec-invoices'); else if (n.go) go(n.go) }
  /* UX-05: the object as a road — when the banner scrolls away, the same next step stays docked at the bottom. */
  const ref = useRef<HTMLDivElement>(null), [away, setAway] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting && e.boundingClientRect.top < 0))
    io.observe(el); return () => io.disconnect()
  }, [])
  const title = translateObjectCopy(n.t, t, objectUserTerms(S)), stage = R.stages.filter(x => x.cur)[0]
  /* In Telegram the same step is Telegram's own big button at the bottom (instead of our dock). */
  const tg = typeof window !== 'undefined' ? (window as unknown as { Telegram?: { WebApp?: TgMain } }).Telegram?.WebApp : undefined
  const clickRef = useRef(click)
  useEffect(() => { clickRef.current = click })
  const label = t(n.btn)
  useEffect(() => {
    const mb = tg?.MainButton
    if (!mb || !tg?.initData) return
    if (n.done) { mb.hide(); return }
    const handler = () => clickRef.current()
    mb.setText(label); mb.onClick(handler); mb.show()
    return () => { mb.offClick(handler); mb.hide() }
  }, [tg, label, n.done])
  return <>
    <div ref={ref} className={'next' + (n.done ? ' done' : '')} data-component="NextActionBanner"><div className="t"><small>{t("Наступна дія")}</small><b>{title}</b><span>{translateObjectCopy(n.d, t, objectUserTerms(S))}</span></div>
      <button className="btn primary" type="button" onClick={click}>{t(n.btn)}</button></div>
    {away && !n.done && !tg?.initData && <div className="next-dock" role="region" aria-label={t("Наступна дія")}>
      <span>{stage ? <small>{t("Крок")} {stage.id} · {t(stage.name)}</small> : null}<b>{title}</b></span>
      <button className="btn primary" type="button" onClick={click}>{t(n.btn)} →</button></div>}
  </>
}

export function LockedStage({ language, text }: { language: 'ua' | 'cz'; text: string }) {
  const t = useT(language)
  return <section className="card"><div className="empty">{t(text)}</div></section>
}
