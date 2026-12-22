import type { WorkingEstimate } from '../estimates/types'
import { CalcIcon } from './CalcTools'
import { CATS, fmt, num, toCents, type CostKey, type ObjectState, type Readiness } from '../../domain/objectScreen'
import { addCost, removeCost, setCost, toScreenModel } from '../../domain/objectScreenAdapter'
import type { Edit, UiState } from './types'

export function CostsCard({ S, R, edit, ui, showToast, setFocus, origin, onMatCalc }: { S: ObjectState; R: Readiness; edit: Edit; ui: UiState; showToast: (text: string, undo?: () => void) => void; setFocus: (id: string) => void; origin: ReturnType<typeof toScreenModel>['costOrigin']; onMatCalc: () => void }) {
  const C = R.C, legacy = new Set(C.review.map(x => x.rid))
  function del(id: string) {
    const o = origin[id]; if (!o) return
    let undo: ((current: WorkingEstimate) => WorkingEstimate) | null = null
    if (!edit(current => { const result = removeCost(current, o); undo = result.undo; return result.doc })) return
    showToast('Витрату видалено', () => { const fn = undo; if (fn) edit(fn) })
  }
  function addIn(k: typeof CATS[number]) { let id = ''; edit(current => { const result = addCost(current, k); id = result.id; return result.doc }); window.setTimeout(() => setFocus('c-' + id + '-name'), 0) }
  return <section className="card" id="sec-costs" data-component="CostsCard"><div className="card-h"><h2>Мої витрати</h2><span className="meta">за бажанням · для прибутку й маржі</span></div>
    {CATS.map(k => {
      const grp = S.costs[k], open = !ui.closedCosts[k]
      let we = 0, cnt = 0
      grp.rows.forEach(r => { const a = num(r.amount); if (a > 0 && r.payer === 'we' && !(k === 'materials' && !r.checked)) { we += toCents(a); cnt++ } })
      const empty = grp.rows.length === 0
      if (empty) return null
      const val = cnt > 0 ? fmt(we) : (grp.none ? fmt(0) : '—')
      return <div className="cgroup" id={'cg-' + k} key={k}><div className="chead"><button className="icon" type="button" aria-expanded={open} aria-label="Згорнути або розгорнути" onClick={() => ui.setClosedCosts(previous => ({ ...previous, [k]: open }))}>{open ? '▾' : '▸'}</button><span className="nm">{grp.label}</span><span className="sm">{cnt} рядків</span><b className="num">{val}</b></div>
        {open && <>
          {grp.rows.map(r => <CostRowView key={r.id} r={r} lg={legacy.has(r.id)} o={origin[r.id]} edit={edit} onDelete={() => del(r.id)} />)}
          <div className="gfoot"><button className="btn link" type="button" onClick={() => addIn(k)}>+ Рядок</button></div>
        </>}
      </div>
    })}
    <div className="gfoot add-cost"><button className="btn sm calc-main" type="button" onClick={onMatCalc}><CalcIcon size={16} /> Порахувати матеріал</button><span className="msg">або додати:</span>{CATS.map(k => <button key={k} className="btn sm" type="button" onClick={() => addIn(k)}>{S.costs[k].label}</button>)}</div>
    {C.known > 0 && <div className="totline"><span>Разом витрат: <b className="num">{fmt(C.known)}</b></span>{C.customer ? <span className="sub">платить замовник, не входить: {fmt(C.customer)}</span> : null}</div>}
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
