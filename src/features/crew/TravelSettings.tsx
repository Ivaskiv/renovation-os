/* Company travel policy (cestovní náhrady): the owner's checkboxes and radios. Statutory rates are shown read-only. */
import { useState } from 'react'
import { TRAVEL_BLOCK_LABEL, travelRatesFor, type Fuel, type TravelPolicy } from '../../domain/travel'

type Props = { policy: TravelPolicy; year: number; busy: boolean; onSave: (p: TravelPolicy) => void }
const FUEL: Record<Fuel, string> = { b95: 'Benzin 95', b98: 'Benzin 98', diesel: 'Nafta', electric: 'Elektřina' }

export function TravelSettings({ policy, year, busy, onSave }: Props) {
  const [p, setP] = useState(policy)
  const set = (patch: Partial<TravelPolicy>) => setP(v => ({ ...v, ...patch }))
  const { rates, stale } = travelRatesFor(year)
  const changed = JSON.stringify(p) !== JSON.stringify(policy)
  const radio = <K extends keyof TravelPolicy>(key: K, value: TravelPolicy[K], label: string) =>
    <label><input type="radio" name={'tp-' + key} checked={p[key] === value} onChange={() => set({ [key]: value } as Partial<TravelPolicy>)} />{label}</label>
  return <details className="adv pay-travel"><summary>Відрядження та стравне <small>{policy.stravne || policy.vehicle.startsWith('own') ? 'увімкнено' : 'вимкнено'}</small></summary>
    <p className="pay-note">Ставки {rates.year}{stale ? ' (нових ще немає)' : ''} — {rates.source}: стравне {rates.stravne.join(' / ')} Kč (мінімум) або до {rates.stravneTaxFreeMax.join(' / ')} Kč без податку; авто {rates.kmCar} Kč/км + пальне.</p>
    <div className="adv-grid">
      <label className="crew-dialog-check"><input type="checkbox" checked={p.stravne} onChange={e => set({ stravne: e.target.checked })} /> Платити стравне за дні на об’єктах</label>
      <div><span className="adv-q">Сума стравного</span><span className="adv-radios">{radio('stravneLevel', 'min', 'мінімум')}{radio('stravneLevel', 'max', 'максимум без податку')}</span></div>
      <div><span className="adv-q">Місце роботи в договорі</span><span className="adv-radios">{radio('placeOfWork', 'office', 'контора / місто фірми')}{radio('placeOfWork', 'site', 'об’єкт')}</span>
        {p.placeOfWork === 'site' && <small>{TRAVEL_BLOCK_LABEL.site_is_workplace[0]}</small>}</div>
      <label className="crew-dialog-check"><input type="checkbox" checked={p.dppTravelAgreed} onChange={e => set({ dppTravelAgreed: e.target.checked })} /> Відрядження вписані в угоди DPP (§ 155)</label>
      <label>Дорога туди й назад, хв <small>додається до годин роботи</small><input type="number" min={0} max={600} value={p.travelMinutes} onChange={e => set({ travelMinutes: Math.max(0, Number(e.target.value) || 0) })} /></label>
      <div><span className="adv-q">Транспорт працівника</span><span className="adv-radios">{radio('vehicle', 'none', 'немає')}{radio('vehicle', 'company', 'авто фірми')}{radio('vehicle', 'own_car', 'своє авто')}{radio('vehicle', 'own_moto', 'свій мотоцикл')}</span></div>
      {p.vehicle.startsWith('own') && <>
        <label>Км на день (туди й назад)<input type="number" min={0} max={2000} value={p.kmPerDay} onChange={e => set({ kmPerDay: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <label>Витрата, л або кВт·год / 100 км <small>з техпаспорта</small><input type="number" min={0} max={60} step={0.1} value={p.consumption} onChange={e => set({ consumption: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <div><span className="adv-q">Пальне</span><span className="adv-radios">{(Object.keys(FUEL) as Fuel[]).map(f => <label key={f}><input type="radio" name="tp-fuel" checked={p.fuel === f} onChange={() => set({ fuel: f })} />{FUEL[f]} · {rates.fuel[f] === null ? 'ціна з чеків' : rates.fuel[f] + ' Kč'}</label>)}</span></div>
        <label>Ціна з чеків, Kč <small>0 = середня ціна з постанови</small><input type="number" min={0} max={200} step={0.1} value={p.fuelPrice} onChange={e => set({ fuelPrice: Math.max(0, Number(e.target.value) || 0) })} aria-invalid={p.fuelPrice === 0 && rates.fuel[p.fuel] === null} />{p.fuelPrice === 0 && rates.fuel[p.fuel] === null && <small className="crew-dialog-err">{TRAVEL_BLOCK_LABEL.fuel_price_needed[0]}</small>}</label>
      </>}
    </div>
    <p className="pay-note">Стравне й компенсація за авто не оподатковуються й не обкладаються страхуванням. OSVČ і фушка їх не отримують.</p>
    <button type="button" className="home-btn primary" disabled={busy || !changed} onClick={() => onSave(p)}>Зберегти правила</button>
  </details>
}
