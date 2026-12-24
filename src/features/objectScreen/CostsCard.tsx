import { DnaNameInput } from '../dna/DnaNameInput'
import { useT } from '../../shared/i18n/useT'
import type { WorkingEstimate } from '../estimates/types'
import { CalcIcon } from './CalcTools'
import { CATS, fmt, num, toCents, type CostKey, type ObjectState, type Readiness } from '../../domain/objectScreen'
import { addCost, removeCost, setCost, toScreenModel } from '../../domain/objectScreenAdapter'
import type { Edit, UiState } from './types'

export function CostsCard({ ownerTerms, language, S, R, edit, ui, showToast, setFocus, origin, onMatCalc }: { ownerTerms: Record<string, string>; language: 'ua' | 'cz'; S: ObjectState; R: Readiness; edit: Edit; ui: UiState; showToast: (text: string, undo?: () => void) => void; setFocus: (id: string) => void; origin: ReturnType<typeof toScreenModel>['costOrigin']; onMatCalc: () => void }) {
  const t = useT(language)
  const C = R.C, legacy = new Set(C.review.map(x => x.rid))
  function del(id: string) {
    const o = origin[id]; if (!o) return
    let undo: ((current: WorkingEstimate) => WorkingEstimate) | null = null
    if (!edit(current => { const result = removeCost(current, o); undo = result.undo; return result.doc })) return
    showToast('Витрату видалено', () => { const fn = undo; if (fn) edit(fn) })
  }
  function addIn(k: typeof CATS[number]) { let id = ''; edit(current => { const result = addCost(current, k); id = result.id; return result.doc }); window.setTimeout(() => setFocus('c-' + id + '-name'), 0) }
  return <section className="card" id="sec-costs" data-component="CostsCard"><div className="card-h"><h2>{t("Мої витрати")}</h2><span className="meta">{t("за бажанням · для прибутку й маржі")}</span></div>
    {CATS.map(k => {
      const grp = S.costs[k], open = !ui.closedCosts[k]
      let we = 0, cnt = 0
      grp.rows.forEach(r => { const a = num(r.amount); if (a > 0 && r.payer === 'we' && !(k === 'materials' && !r.checked)) { we += toCents(a); cnt++ } })
      const empty = grp.rows.length === 0
      if (empty) return null
      const val = cnt > 0 ? fmt(we) : (grp.none ? fmt(0) : '—')
      return <div className="cgroup" id={'cg-' + k} key={k}><div className="chead"><button className="icon" type="button" aria-expanded={open} aria-label={t("Згорнути або розгорнути")} onClick={() => ui.setClosedCosts(previous => ({ ...previous, [k]: open }))}>{open ? '▾' : '▸'}</button><span className="nm">{t(grp.label)}</span><span className="sm">{t(cnt + " рядків")}</span><b className="num">{val}</b></div>
        {open && <>
          {grp.rows.map(r => <CostRowView ownerTerms={ownerTerms} language={language} key={r.id} r={r} lg={legacy.has(r.id)} o={origin[r.id]} edit={edit} onDelete={() => del(r.id)} />)}
          <div className="gfoot"><button className="btn link" type="button" onClick={() => addIn(k)}>{t("+ Рядок")}</button></div>
        </>}
      </div>
    })}
    <div className="gfoot add-cost"><button className="btn sm calc-main" type="button" onClick={onMatCalc}><CalcIcon size={16} />{t(" Порахувати матеріал")}</button><span className="msg">{t("або додати:")}</span>{CATS.map(k => <button key={k} className="btn sm" type="button" onClick={() => addIn(k)}>{t(S.costs[k].label)}</button>)}</div>
    {C.known > 0 && <div className="totline"><span>{t("Разом витрат: ")}<b className="num">{fmt(C.known)}</b></span>{C.customer ? <span className="sub">{t("платить замовник, не входить: ")}{fmt(C.customer)}</span> : null}</div>}
  </section>
}

function CostRowView({ ownerTerms, language, r, lg, o, edit, onDelete }: { ownerTerms: Record<string, string>; language: 'ua' | 'cz'; r: ObjectState['costs'][CostKey]['rows'][number]; lg: boolean; o: ReturnType<typeof toScreenModel>['costOrigin'][string] | undefined; edit: Edit; onDelete: () => void }) {
  const t = useT(language)
  const unk = !(num(r.amount) > 0), linked = o?.kind !== 'section'
  const set = (field: 'name' | 'amount' | 'payer') => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { const value = event.target.value; if (o) edit(current => setCost(current, o, field, value)) }
  return <>
    <div className={'crow' + (unk ? ' unk' : '') + (lg ? ' leg' : '')}><div className="cn"><DnaNameInput ownerTerms={ownerTerms} language={language} id={'c-' + r.id + '-name'} value={r.name} placeholder={t("Назва витрати")} aria-label={t("Назва витрати")} readOnly={linked} title={linked ? t('Сума з рядка кошторису або прогнозу; назва формується автоматично.') : undefined} onChange={set('name')} /></div>
      <div className="ca"><input className="amt" id={'c-' + r.id + '-amount'} inputMode="decimal" value={r.amount} placeholder="0" aria-label={t("Сума, Kč")} onChange={set('amount')} /></div>
      <div className="cp"><div className="cp-wrap"><select aria-label={t("Хто платить")} value={r.payer === 'customer' ? 'customer' : 'we'} disabled={linked} onChange={set('payer')}><option value="we">{t("Платить підрядник")}</option><option value="customer">{t("Платить замовник")}</option></select></div></div>
      <div className="cx"><button className="icon" type="button" aria-label={t("Видалити витрату")} onClick={onDelete}>×</button></div></div>
    {lg && <div className="legnote"><span>{t("⚠ Не враховано в прогнозі: можливий дубль матеріалів під роботами.")}</span><button className="btn sm" type="button" onClick={onDelete}>{t("Видалити дубль")}</button></div>}
  </>
}
