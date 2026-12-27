/* The first person straight from the payroll screen: name, phone, hourly rate and the form of work.
   The rest (skills, travel facts, the form advisor) is in the person's profile on the crew page. */
import { useState } from 'react'
import { ENGAGEMENTS, ENGAGEMENT_LABEL, type Engagement } from '../../domain/crew'

type Props = { ua: boolean; busy: boolean; onAdd: (m: { name: string; phone: string | null; hourly_rate_cents: number | null; engagement: Engagement }) => void; onCancel: () => void }

export function QuickMember({ ua, busy, onAdd, onCancel }: Props) {
  const [name, setName] = useState(''), [phone, setPhone] = useState(''), [rate, setRate] = useState(''), [form, setForm] = useState<Engagement>('dpp')
  const kc = Number(rate.replace(',', '.'))
  const rateOk = rate.trim() === '' || (kc > 0 && kc <= 10000)
  return <form className="adv pay-quick" onSubmit={e => { e.preventDefault(); if (name.trim() && rateOk) onAdd({ name: name.trim(), phone: phone.trim() || null, hourly_rate_cents: rate.trim() ? Math.round(kc * 100) : null, engagement: form }) }}>
    <b>{ua ? 'Новий працівник' : 'Nový pracovník'}</b>
    <div className="adv-grid">
      <label>{ua ? 'Ім’я' : 'Jméno'}<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder={ua ? 'Олег Коваленко' : 'Jan Novák'} /></label>
      <label>{ua ? 'Телефон' : 'Telefon'}<input inputMode="tel" maxLength={40} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+420 777 123 456" /></label>
      <label>{ua ? 'Ставка, Kč/год' : 'Sazba, Kč/h'}<input inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} placeholder="250" aria-invalid={!rateOk} /></label>
    </div>
    <div><span className="adv-q">{ua ? 'Форма роботи' : 'Forma práce'}</span><span className="adv-radios">{ENGAGEMENTS.filter(k => k !== 'fuska').map(k => <label key={k}><input type="radio" name="qm-form" checked={form === k} onChange={() => setForm(k)} />{ENGAGEMENT_LABEL[k][ua ? 0 : 1]}</label>)}</span>
      <small>{ua ? 'Не знаєте, що вигідніше? Порадник у профілі працівника покаже.' : 'Nevíte? Poradce v profilu pracovníka ukáže.'}</small></div>
    <div className="pay-actions"><button type="submit" className="home-btn primary" disabled={busy || !name.trim() || !rateOk}>{ua ? 'Додати' : 'Přidat'}</button><button type="button" className="home-btn" onClick={onCancel}>{ua ? 'Скасувати' : 'Zrušit'}</button></div>
  </form>
}
