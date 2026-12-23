import { useT } from '../../shared/i18n/useT'
/* UX-09: two calculators with one calculator icon — quantity by area (rooms) and material by area (packs). */
import { useEffect, useRef, useState } from 'react'
import { MAT_PRESETS, fmt, matCalc, num, roomsArea, type Room } from '../../domain/objectScreen'

export function CalcIcon({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <rect x="4" y="2.5" width="16" height="19" rx="2.5" /><rect x="7" y="5.5" width="10" height="4" rx="1" />
    <path d="M8 13h.01M12 13h.01M16 13h.01M8 16.5h.01M12 16.5h.01M16 16.5h.01M8 20h.01M12 20h4" /></svg>
}

function Dialog({ language, title, onClose, children }: { language: 'ua' | 'cz'; title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useT(language)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input,select,button:not(.dlg-x)')?.focus()
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('keydown', esc); prev?.focus?.() }
  }, [onClose])
  return <div className="overlay" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="dialog calc-dialog" role="dialog" aria-modal="true" aria-labelledby="calc-title" ref={ref}>
      <button className="dlg-x" type="button" aria-label={t("Закрити")} onClick={onClose}>×</button>
      <h3 id="calc-title"><CalcIcon /> {title}</h3>{children}</div></div>
}
const dec = (value: string) => value.replace(/[^\d.,]/g, '')
const show = (n: number) => String(n).replace('.', ',')

/* Quantity of a work row: object area, or rooms (length × width), result in m². */
export function QtyCalcDialog({ language, workName, objectArea, onApply, onClose }: { language: 'ua' | 'cz'; workName: string; objectArea: string; onApply: (qty: string) => void; onClose: () => void }) {
  const t = useT(language)
  const [rooms, setRooms] = useState<Room[]>([{ name: t('Кімната') + ' 1', l: '', w: '' }])
  const ra = roomsArea(rooms), area = num(objectArea)
  const set = (i: number, key: keyof Room, value: string) => setRooms(prev => prev.map((r, j) => j === i ? { ...r, [key]: key === 'name' ? value : dec(value) } : r))
  return <Dialog language={language} title={t('Кількість за площею') + (workName ? ' · ' + workName : '')} onClose={onClose}>
    {area > 0 && <div className="btns" style={{ marginTop: 0 }}><button className="btn" type="button" onClick={() => onApply(show(area))}>{t("Площа об'єкта: " + show(area) + ' м²')}</button></div>}
    {rooms.map((r, i) => <div className="room-row" key={i}>
      <input aria-label={t("Назва кімнати")} value={r.name} onChange={e => set(i, 'name', e.target.value)} />
      <input aria-label={t("Довжина, м")} inputMode="decimal" placeholder={t("Довжина, м")} value={r.l} onChange={e => set(i, 'l', e.target.value)} />
      <span aria-hidden="true">×</span>
      <input aria-label={t("Ширина, м")} inputMode="decimal" placeholder={t("Ширина, м")} value={r.w} onChange={e => set(i, 'w', e.target.value)} />
      <button className="icon" type="button" aria-label={t("Видалити кімнату")} disabled={rooms.length < 2} onClick={() => setRooms(prev => prev.filter((_, j) => j !== i))}>×</button></div>)}
    <button className="btn link" type="button" onClick={() => setRooms(prev => [...prev, { name: t('Кімната') + ' ' + (prev.length + 1), l: '', w: '' }])}>{t("+ Кімната")}</button>
    <div className="calc-result"><small>{t("Разом")}</small><b className="num">{t(ra.ok ? show(ra.total) + ' м²' : '—')}</b></div>
    <div className="btns"><button className="btn primary" type="button" disabled={!ra.ok} onClick={() => onApply(show(ra.total))}>{t("Підставити в кількість")}</button><button className="btn" type="button" onClick={onClose}>{t("Скасувати")}</button></div>
  </Dialog>
}

/* Material by area: area × consumption + waste % → whole packs → amount. Goes to «Мої витрати → Матеріали». */
export function MaterialCalcDialog({ language, objectArea, purchase, onApply, onClose }: { language: 'ua' | 'cz'; objectArea: string; purchase: string; onApply: (name: string, amount: string, payer: string) => void; onClose: () => void }) {
  const t = useT(language)
  const [mat, setMat] = useState(0)
  const p = MAT_PRESETS[mat]
  const [c, setC] = useState({ area: num(objectArea) > 0 ? objectArea : '', rate: String(p.rate), waste: '10', pack: String(p.pack), price: String(p.price) })
  const [payer, setPayer] = useState(purchase === 'customer' ? 'customer' : 'we')
  const [manual, setManual] = useState('')
  const res = matCalc(c), man = num(manual)
  const pick = (i: number) => { const q = MAT_PRESETS[i]; setMat(i); setC(prev => ({ ...prev, rate: String(q.rate), pack: String(q.pack), price: String(q.price) })) }
  const fld = (key: keyof typeof c, label: string) => <div className="field"><label htmlFor={'mc-' + key}>{t(label)}</label><input id={'mc-' + key} inputMode="decimal" value={c[key]} onChange={e => { const v = dec(e.target.value); setC(prev => ({ ...prev, [key]: v })) }} /></div>
  const apply = () => {
    if (man > 0) onApply(p.n, String(man), payer)
    else if (res) onApply(p.n + ' · ' + res.packs + ' уп. по ' + show(num(c.pack)) + ' ' + p.pu, String(res.cents / 100), payer)
  }
  return <Dialog language={language} title={t("Порахувати матеріал")} onClose={onClose}>
    <div className="field"><label htmlFor="mc-mat">{t("Матеріал")}</label><select id="mc-mat" value={mat} onChange={e => pick(Number(e.target.value))}>{MAT_PRESETS.map((m, i) => <option key={m.n} value={i}>{t(m.n)}</option>)}</select></div>
    <div className="cgrid">{fld('area', 'Площа, м²')}{fld('rate', 'Витрата, ' + p.ru)}{fld('waste', 'Запас, %')}{fld('pack', 'Упаковка, ' + p.pu)}{fld('price', 'Ціна упаковки, Kč')}</div>
    <div className="seg" role="radiogroup" aria-label={t("Хто платить")}>{[['we', 'Платимо ми'], ['customer', 'Платить замовник']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={payer === v} onClick={() => setPayer(v)}>{t(l)}</button>)}</div>
    {res ? <div className="calc-result three"><div><small>{t("Потрібно")}</small><b className="num">{show(res.need)} {t(p.pu)}</b></div><div><small>{t("Купити")}</small><b className="num">{res.packs}{t(" уп.")}</b></div><div><small>{t("Сума")}</small><b className="num">{fmt(res.cents)}</b></div></div>
      : <p className="msg">{t("Заповніть площу, витрату, упаковку й ціну.")}</p>}
    <div className="field"><label htmlFor="mc-manual">{t("Або сума вручну, Kč")}</label><input id="mc-manual" inputMode="decimal" value={manual} placeholder={t("якщо вже знаєте суму")} onChange={e => setManual(dec(e.target.value))} /></div>
    <div className="btns"><button className="btn primary" type="button" disabled={!res && !(man > 0)} onClick={apply}>{t("Додати в матеріали")}</button><button className="btn" type="button" onClick={onClose}>{t("Скасувати")}</button></div>
  </Dialog>
}
