import { useState } from 'react'
import { nextAction, type ObjectState, type Readiness } from '../../domain/objectScreen'

function TitleInput({ value, onRename }: { value: string; onRename: (name: string) => void }) {
  const [text, setText] = useState(value) /* remounted by key when the saved name changes */
  const commit = () => { const clean = text.trim(); if (!clean) { setText(value); return } if (clean !== value) onRename(clean) }
  return <input id="f-name" className="title-input" value={text} aria-label="Назва об'єкта" autoComplete="off" maxLength={200} onChange={event => setText(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { setText(value); event.currentTarget.blur() } }} />
}

export function Header({ S, R, dirty, status, savedAt, menu, menuRef, canDelete, onBack, onSave, onMenu, onAskDelete, view, onView, onRename }: { S: ObjectState; R: Readiness; dirty: boolean; status: string; savedAt: Date | null; menu: boolean; menuRef: React.RefObject<HTMLDivElement | null>; canDelete: boolean; onBack: () => void; onSave: () => void; onMenu: () => void; onAskDelete: () => void; view: number; onView: (v: number) => void; onRename: (name: string) => void }) {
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
      const sm = st.done ? 'готово' : st.cur ? 'зараз' : ''
      return <li key={st.id}><button className={'stage' + (st.done ? ' done' : '') + (st.id === view ? ' cur' : '') + (st.lock ? ' lock' : '')} type="button" aria-current={st.id === view ? 'step' : undefined} onClick={() => onView(st.id)}><span className="ix">{st.done ? '✓' : st.id}</span><span><b>{st.name}</b>{sm && <small>{sm}</small>}</span></button></li>
    })}</ol>
  </header>
}

export function NextBar({ S, R, go, takePrice, approve }: { S: ObjectState; R: Readiness; go: (id: string) => void; takePrice: () => void; approve: () => void }) {
  const n = nextAction(S, R)
  const click = () => { if (n.act === 'takePrice') takePrice(); else if (n.act === 'approve') approve(); else if (n.act === 'newVersion') go('sec-send'); else if (n.act === 'invNext') go('sec-invoices'); else if (n.go) go(n.go) }
  return <div className={'next' + (n.done ? ' done' : '')} data-component="NextActionBanner"><div className="t"><small>Наступна дія</small><b>{n.t}</b><span>{n.d}</span></div>
    <button className="btn primary" type="button" onClick={click}>{n.btn}</button></div>
}

export function LockedStage({ text }: { text: string }) {
  return <section className="card"><div className="empty">{text}</div></section>
}
