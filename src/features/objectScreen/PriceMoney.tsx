import { useT } from '../../shared/i18n/useT'
import type { WorkingEstimate } from '../estimates/types'
import { invoiceTotals, type Invoice } from './useLifecycle'
import { fmt, marginCalc, num, pct, toCents, type ObjectState, type Readiness } from '../../domain/objectScreen'
import { setPrice } from '../../domain/objectScreenAdapter'
import type { Edit } from './types'

export function PriceCard({ language, S, R, doc, edit, takePrice, go, locked }: { language: 'ua' | 'cz'; S: ObjectState; R: Readiness; doc: WorkingEstimate; edit: Edit; takePrice: () => void; go: (id: string) => void; locked: boolean }) {
  const t = useT(language)
  const T = R.T, F = R.C, Pn = num(S.price), Pc = Pn > 0 ? toCents(Pn) : 0, M = marginCalc(Pc, F, S.target)
  const diff = Pc > 0 && T.total > 0 && Pc !== T.total ? Pc - T.total : 0, bud = num(S.project.budget)
  let right: React.ReactNode
  if (M.state === 'noPrice') right = null
  else if (M.state === 'noCosts') right = <div className="empty">{t("Маржа з’явиться, коли внесете витрати. ")}<button className="btn link" type="button" onClick={() => go('sec-costs')}>{t("Мої витрати")}</button></div>
  else if (M.state === 'partial') right = <><div className="tiles"><div className="tile warn"><small>{t("Маржа (не підтверджена)")}</small><b className="num">{t('до ' + pct(M.maxM))}</b></div>
      <div className="tile"><small>{t("Відомі витрати (частина)")}</small><b className="num">{fmt(M.known)}</b></div>
      <div className="tile"><small>{t('Макс. витрати для цілі ' + S.target + ' %')}</small><b className="num">{fmt(M.cmax)}</b></div>
      <div className={'tile ' + (M.room < 0 ? 'bad' : 'ok')}><small>{t(M.room < 0 ? 'Вже понад межу цілі' : 'Ще можна на невідоме')}</small><b className="num">{fmt(Math.abs(M.room))}</b></div></div>
    </>
  else {
    const cls = M.status, width = Math.max(0, Math.min(100, M.m / 40 * 100)), mark = S.target / 40 * 100
    right = <><div className="tiles"><div className={'tile ' + cls}><small>{t("Маржа")}</small><b className="num">{pct(M.m)}</b></div>
      <div className="tile"><small>{t("Прибуток (ціна − витрати)")}</small><b className="num">{fmt(M.profit)}</b></div>
      <div className="tile"><small>{t('Макс. витрати для цілі ' + S.target + ' %')}</small><b className="num">{fmt(M.cmax)}</b></div>
      <div className={'tile ' + (M.reserve < 0 ? cls : 'ok')}><small>{t(M.reserve < 0 ? 'Перевитрата до цілі' : 'Резерв до цілі')}</small><b className="num">{fmt(Math.abs(M.reserve))}</b></div></div>
      <div className="meter" aria-hidden="true"><i className={'fill ' + cls} style={{ width: width + '%' }}></i><b className="mark" style={{ left: mark + '%' }}></b></div><div className="meter-l"><span>0 %</span><span>{t('ціль ' + S.target + ' %')}</span><span>40 %</span></div>
      <div className={'note ' + (cls === 'ok' ? 'ok' : cls)}><span>{cls === 'ok' ? '✓' : '⚠'}</span><span>{t(cls === 'ok' ? 'Маржа досягає цілі.' : 'Маржа нижче цілі на ' + pct(S.target - M.m) + '. Зменшіть витрати на ' + fmt(Math.abs(M.reserve)) + ' або підніміть ціну.')}</span></div></>
  }
  return <section className="card" id="sec-price" data-component="ContractPriceMarginCard"><div className="card-h"><h2>{t("Договірна ціна")}</h2></div><div className="pm"><div>
    <div className="field"><label htmlFor="f-price">{t("Договірна ціна, Kč")}</label><input id="f-price" className="num" inputMode="decimal" value={locked ? S.price : doc.contractPrice} placeholder={t("Вкажіть ціну")} readOnly={locked} aria-readonly={locked} onChange={event => { if (locked) return; const value = event.target.value; edit(current => setPrice(current, value)) }} /><div className="msg">{t(locked ? 'Зафіксовано у v' + S.version.n + '. Змінити — «Нова версія» на етапі «Надіслати».' : 'Без ПДВ.')}</div></div>
    {T.total > 0 && !locked && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}><button className="btn sm" type="button" onClick={takePrice}>{t('Взяти з кошторису (' + fmt(T.total) + ')')}</button></div>}
    {diff ? <div className={'msg ' + (diff < 0 ? 'warn' : 'ok')}>{t(diff < 0 ? 'Знижка до кошторису: ' : 'Надбавка до кошторису: ')}{fmt(Math.abs(diff))}</div> : null}
    {Pc > 0 && bud > 0 && Pc > toCents(bud) && <div className="note warn"><span>⚠</span><span>{t('Ціна вища за бюджет замовника на ' + fmt(Pc - toCents(bud)) + '. Підготуйте обґрунтування.')}</span></div>}
  </div><div>{right}</div></div></section>
}

export function MoneyPanel({ language, S, R, invoices, contractCents }: { language: 'ua' | 'cz'; S: ObjectState; R: Readiness; invoices: Invoice[]; contractCents: number }) {
  const t = useT(language)
  const F = R.C, Pn = num(S.price), Pc = Pn > 0 ? toCents(Pn) : 0, M = marginCalc(Pc, F, S.target), bud = num(S.project.budget)
  const T = invoiceTotals(invoices, contractCents)
  const tile = (label: string, value: string, cls = '') => <div className={'tile ' + cls} key={label}><small>{t(label)}</small><b className="num">{value}</b></div>
  return <aside><div className="checks money" data-component="MoneyPanel"><h3>{t("Гроші")}</h3><div className="money-tiles">
    {tile('Ціна договору', Pc > 0 ? fmt(Pc) : '—')}
    {tile('Витрати', F.known > 0 ? fmt(F.known) + (F.complete ? '' : '+') : '—')}
    {tile(M.state === 'ok' ? 'Прибуток · маржа' : 'Прибуток', M.state === 'ok' ? fmt(M.profit) + ' · ' + pct(M.m) : '—', M.state === 'ok' ? M.status : '')}
    {tile('Бюджет замовника', bud > 0 ? fmt(toCents(bud)) : '—', bud > 0 && Pc > toCents(bud) ? 'warn' : '')}
    {S.approved && tile('Отримано', fmt(T.paid), 'ok')}
    {S.approved && T.open > 0 && tile('Очікуємо', fmt(T.open), T.overdue.length ? 'bad' : '')}
  </div>{M.state !== 'ok' && Pc > 0 && <p className="msg">{t(F.known > 0 ? "Прибуток з’явиться, коли буде відома ціна праці: підряд або години бригади." : "Прибуток з’явиться, коли внесете витрати.")}</p>}</div></aside>
}
