import { Fragment } from 'react'
import type { DraftRow, WorkingEstimate } from '../estimates/types'
import { CalcIcon } from './CalcTools'
import { UNITS, fmt, matOf, num, rowAmount, type Group, type ObjectState, type Readiness, type Row } from '../../domain/objectScreen'
import { addGroup, addWorkRow, removeEmptyGroup, removeWorkRow, renameGroup, restoreRow, setMaterial, setWorkField, startManual, toggleNoMaterials } from '../../domain/objectScreenAdapter'
import { BLOCKED, ESTIMATE_COLS } from './constants'
import type { Catalog, Edit, UiState } from './types'

function amountCell(r: Row) {
  const a = rowAmount(r)
  if (a.kind === 'normal') return <>{fmt(a.cents)}</>
  if (a.kind === 'lump') return <>{fmt(a.cents)}<span className="badge">паушально</span></>
  if (a.kind === 'incomplete') return <>—<small>не враховано: {a.why}</small></>
  return <>—</>
}

export function EstimateCard({ S, R, doc, edit, ui, showToast, setFocus, legacyHidden, catalog, onQtyCalc }: { S: ObjectState; R: Readiness; doc: WorkingEstimate; edit: Edit; ui: UiState; showToast: (text: string, undo?: () => void) => void; setFocus: (id: string) => void; legacyHidden: number; catalog: Catalog; onQtyCalc: (r: Row) => void }) {
  const addToLibrary = (name: string) => { catalog.add(name).then(item => showToast('«' + item.name + '» додано в бібліотеку'), () => showToast('Не вдалося додати в бібліотеку')) }
  const T = R.T
  const purchase = S.project.purchase
  function delRow(r: Row) {
    const removed = removeWorkRow(doc, r.id)
    if (!removed.row) return
    const row: DraftRow = removed.row, index = removed.index
    if (!edit(current => removeWorkRow(current, r.id).doc)) return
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
          {open && <>{g.rows.map(r => <Fragment key={r.id}><EstimateRow g={g} r={r} edit={edit} onDelete={() => delRow(r)} catalog={catalog} onAddToLibrary={addToLibrary} onQtyCalc={() => onQtyCalc(r)} /><MaterialLine r={r} edit={edit} purchase={purchase} /></Fragment>)}<div className="gfoot"><button className="btn link" type="button" onClick={() => addRow(g)}>+ Рядок</button></div></>}
        </div>
      })}
      <div className="tfoot"><div><span className="meta">Разом за кошторисом</span><div className="tot num">{fmt(T.total)}</div></div>
        <div className={'msg ' + (T.incomplete.length ? 'warn' : 'ok')} style={{ margin: 0, alignSelf: 'center' }}>{T.incomplete.length ? 'не враховано ' + T.incomplete.length + ' ' + (T.incomplete.length === 1 ? 'рядок' : 'рядків') + ': ' + T.incomplete.map(x => x.name || 'без назви').join(', ') : 'усі рядки враховано'}</div></div></div>
    <div style={{ marginTop: 10 }}><button className="btn sm" type="button" onClick={() => { const result = addGroup(doc); edit(() => result.doc); setFocus('g-' + result.id + '-name') }}>+ Група</button></div>
    <div className="msg">Без ПДВ.{legacyHidden ? ' Підсумкові рядки з Excel (' + legacyHidden + ') у суму не входять.' : ''}</div>
  </section>
}

function EstimateRow({ g, r, edit, onDelete, catalog, onAddToLibrary, onQtyCalc }: { g: Group; r: Row; edit: Edit; onDelete: () => void; catalog: Catalog; onAddToLibrary: (name: string) => void; onQtyCalc: () => void }) {
  const a = rowAmount(r), lumpish = r.unit === 'паушально'
  const units = UNITS.includes(r.unit) ? UNITS : [...UNITS, r.unit]
  const set = (field: 'name' | 'qty' | 'unit' | 'price') => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { const value = event.target.value; edit(current => setWorkField(current, r.id, field, value)) }
  return <div className={'trow ' + a.kind} role="row" data-group={g.id}>
    <div className="c-name" role="cell"><input id={'r-' + r.id + '-name'} value={r.name} placeholder="Почніть вводити або оберіть" aria-label="Назва роботи" list="work-catalog" autoComplete="off" onChange={event => { const value = event.target.value, hit = catalog.find(value); edit(current => { const next = setWorkField(current, r.id, 'name', value); return hit?.unit && !r.unit ? setWorkField(next, r.id, 'unit', hit.unit) : next }) }} />{r.name.trim() && !catalog.find(r.name) && <button className="btn link lib-add" type="button" onClick={() => onAddToLibrary(r.name)}>+ у бібліотеку</button>}</div>
    <div className="c-price" role="cell"><span className="c-cap">Ціна</span><input id={'r-' + r.id + '-price'} inputMode="decimal" value={r.price} aria-label="Ціна за одиницю" placeholder="0" onChange={set('price')} /></div>
    <div className="c-qty" role="cell"><span className="c-cap">Кільк.</span><input id={'r-' + r.id + '-qty'} inputMode="decimal" value={r.qty} aria-label="Кількість" placeholder="—" title="Порожньо: ціна за всю роботу" disabled={lumpish} onChange={set('qty')} /><button className="calc-btn" type="button" aria-label="Порахувати кількість за площею" title="Порахувати за площею" disabled={lumpish} onClick={onQtyCalc}><CalcIcon size={16} /></button></div>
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
