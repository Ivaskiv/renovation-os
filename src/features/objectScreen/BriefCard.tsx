import { useState } from 'react'
import { useT } from '../../shared/i18n/useT'
import { validEmail, validPhone, fmt, num, toCents, type ObjectState } from '../../domain/objectScreen'
import type { BriefDraft } from '../../domain/objectScreenAdapter'

const BRIEF_MSG = {
  invalid: 'Перевірте значення: площа більша за 0, кімнат ціле число, бюджет число, завершення не раніше початку.',
  conflict: 'Відомості хтось змінив. Оновіть сторінку, щоб побачити актуальні значення.',
  error: 'Не вдалося зберегти. Спробуйте ще раз.',
}
/* Brief fields are saved through save_project_brief (own revision); the customer name through save_project_identity. */

export function BriefCard({ language, S, open, onToggle, error, budgetCurrency, draft, onEdit, onSave, onDiscard, state }: { language: 'ua' | 'cz'; S: ObjectState; open: boolean; onToggle: () => void; error: boolean; budgetCurrency: string; draft: BriefDraft; onEdit: (patch: BriefDraft) => void; onSave: () => void; onDiscard: () => void; state: 'idle' | 'saving' | 'invalid' | 'conflict' | 'error' }) {
  const t = useT(language)
  const p = S.project
  const v = (k: keyof BriefDraft): string => draft[k] ?? (p as unknown as Record<string, string>)[k] ?? ''
  const bud = num(v('budget')), foreign = !!budgetCurrency && budgetCurrency !== 'CZK'
  const sum = [v('area') ? v('area') + ' м²' : '', v('rooms') ? v('rooms') + ' зон' : '', v('purchase') === 'we' ? 'матеріали: підрядник' : 'матеріали: замовник', v('start') && v('end') ? v('start') + ' → ' + v('end') : '', bud > 0 ? 'бюджет ' + fmt(toCents(bud)) : ''].filter(Boolean).join(' · ')
  const dirty = Object.keys(draft).length > 0, busy = state === 'saving'
  /* UX-04: rare details (materials, delivery, dates, budget) wait under «Більше деталей» unless something is filled in. */
  const [moreOpen, setMoreOpen] = useState(false)
  const more = moreOpen || !!(v('start') || v('end') || v('budget'))
  const locked = (id: string, label: string, value: string) => <div className="field ro"><label htmlFor={id}>{t(label)}</label><input id={id} className="ro-input" value={value} autoComplete="off" readOnly aria-readonly="true" placeholder={t("не вказано")} /></div>
  const field = (id: string, key: keyof BriefDraft, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <div className="field"><label htmlFor={id}>{t(label)}</label><input id={id} value={v(key)} autoComplete="off" disabled={busy} onChange={event => onEdit({ [key]: event.target.value })} {...extra} placeholder={extra.placeholder ? t(extra.placeholder) : undefined} /></div>
  const seg = (key: 'purchase' | 'delivery', label: string, opts: [string, string][]) => <div className="seg" role="radiogroup" aria-label={t(label)}>{opts.map(([val, text]) => <button key={val} type="button" role="radio" aria-checked={v(key) === val} disabled={busy} onClick={() => onEdit({ [key]: val })}>{t(text)}</button>)}</div>
  return <section className="card" id="sec-brief" data-component="BriefCard"><div className="card-h"><h2>{t("Відомості про об'єкт")}</h2><span className="meta">{open ? '' : t(sum)}</span><button className="btn sm" type="button" aria-expanded={open} onClick={onToggle}>{t(open ? 'Згорнути' : 'Редагувати')}</button></div>
    {open && <>
      <div className="row">{field('f-customer', 'customer', 'Клієнт', { maxLength: 200, placeholder: 'Ім\'я або фірма' })}{field('f-phone', 'phone', 'Телефон', { type: 'tel', inputMode: 'tel', placeholder: '+420 777 123 456' })}{field('f-email', 'email', 'Email', { type: 'text', inputMode: 'email', autoComplete: 'email', autoCapitalize: 'none', spellCheck: false, placeholder: 'name@example.cz' })}</div>
      <div className="row">{field('f-address', 'address', 'Адреса', { placeholder: 'Вулиця, місто, поверх' })}{field('f-area', 'area', t('Площа') + ', ' + t('м²'), { inputMode: 'decimal' })}{field('f-rooms', 'rooms', 'Кімнати / зони', { inputMode: 'numeric' })}</div>
      {more ? <>
      <div className="row"><div className="field"><span className="lbl">{t("Закупівля матеріалів")}</span>{seg('purchase', 'Закупівля матеріалів', [['we', 'Підрядник (ми)'], ['customer', 'Замовник']])}</div><div className="field"><span className="lbl">{t("Доставка")}</span>{seg('delivery', 'Доставка', [['we', 'Підрядник (ми)'], ['customer', 'Замовник'], ['supplier', 'Постачальник']])}</div></div>
      <div className="row">{field('f-start', 'start', 'Початок', { type: 'date' })}{field('f-end', 'end', 'Завершення', { type: 'date' })}{foreign ? locked('f-budget', 'Бюджет замовника, Kč', '') : field('f-budget', 'budget', 'Бюджет замовника, Kč', { inputMode: 'decimal', placeholder: '350 000' })}</div>
      </> : <button className="btn sm" type="button" onClick={() => setMoreOpen(true)}>{t('Більше деталей')} ▾</button>}
      {v('end') && v('start') && v('end') < v('start') && <div className="msg bad">{t("Завершення раніше за початок")}</div>}
      {foreign && <div className="msg warn">{t('Бюджет вказано в ' + budgetCurrency + ': не порівнюється з цінами в Kč і тут не змінюється.')}</div>}
      {v('phone').trim() && !validPhone(v('phone')) && <div className="msg bad">{t("Телефон: лише цифри, пробіли, дужки, дефіс і «+».")}</div>}
      {v('email').trim() && !validEmail(v('email')) && <div className="msg bad">{t("Email має вигляд name@example.cz.")}</div>}
      <div className="btns" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        {(busy || (dirty && state === 'idle')) && <span className="msg" role="status">{t("Зберігаю…")}</span>}
        {state === 'error' && <button className="btn sm" type="button" onClick={onSave}>{t("Повторити збереження")}</button>}
        {dirty && (state === 'invalid' || state === 'conflict') && <button className="btn sm" type="button" onClick={onDiscard}>{t("Скасувати зміни")}</button>}
      </div>
      {state !== 'idle' && state !== 'saving' && <div className="msg bad" role="alert">{t(BRIEF_MSG[state])}</div>}
      {error && <div className="msg bad" role="alert">{t("Не вдалося завантажити відомості. Оновіть сторінку.")}</div>}
    </>}
  </section>
}
