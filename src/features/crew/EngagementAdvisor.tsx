/* Engagement advisor inside the member profile: the owner ticks the facts, sees every legal form side by side
   (worker gets / firm pays / risk) and picks one. All numbers come from src/domain/engagementAdvisor.ts. */
import { ENGAGEMENT_LABEL, type Engagement } from '../../domain/crew'
import { REASON_LABEL, compareEngagements, recommend, svarcRisk, type Equipment, type Tri, type WorkerFacts } from '../../domain/engagementAdvisor'
import { crowns } from '../../domain/portfolio'

type Props = { facts: WorkerFacts; equipment: Equipment; rateCents: number | null; hours: number; year: number
  onFacts: (f: WorkerFacts) => void; onEquipment: (e: Equipment) => void; onHours: (h: number) => void; onYear: (y: number) => void; years: number[]; onPick: (k: Engagement) => void; chosen: string }

const RISK = { ok: ['✓ законно', 'risk-ok'], warn: ['! перевірте', 'risk-warn'], block: ['✕ не можна', 'risk-block'] } as const
const OSVC_SIGNS: [keyof WorkerFacts['osvc'], string][] = [['pricedPerJob', 'Бере ціну за роботу, а не за години'], ['otherClients', 'Має інших замовників'],
  ['ownTools', 'Працює своїм інструментом'], ['canSubstitute', 'Може передати роботу іншому'], ['ownSchedule', 'Сам вирішує, коли працює']]

export function EngagementAdvisor({ facts, equipment, rateCents, hours, year, years, onFacts, onEquipment, onHours, onYear, onPick, chosen }: Props) {
  const set = (patch: Partial<WorkerFacts>) => onFacts({ ...facts, ...patch })
  const setOsvc = (patch: Partial<WorkerFacts['osvc']>) => onFacts({ ...facts, osvc: { ...facts.osvc, ...patch } })
  const options = rateCents && hours > 0 ? compareEngagements({ year, hours, rate_cents: rateCents, facts, equipment }) : []
  const best = recommend(options)
  const svarc = svarcRisk(facts.osvc)
  const tri = (name: string, value: Tri, on: (v: Tri) => void) => <span className="adv-radios" role="radiogroup" aria-label={name}>
    {(['yes', 'no', 'unknown'] as Tri[]).map(v => <label key={v}><input type="radio" name={name} checked={value === v} onChange={() => on(v)} />{v === 'yes' ? 'так' : v === 'no' ? 'ні' : 'не знаю'}</label>)}</span>
  return <fieldset className="adv">
    <legend>Порадник форми роботи <small>рахується одразу · ставки</small> <select aria-label="Рік ставок" value={year} onChange={e => onYear(Number(e.target.value))}>{years.map(y => <option key={y} value={y}>{y}</option>)}</select></legend>
    <div className="adv-grid">
      <label>Годин на місяць (очікувано)<input type="number" min={1} max={300} value={hours} onChange={e => onHours(Math.max(0, Math.min(300, Number(e.target.value) || 0)))} /></label>
      <div><span className="adv-q">Є інше медичне страхування? <small>основна робота, студент, пенсіонер, OSVČ</small></span>{tri('ins', facts.otherHealthInsurance, v => set({ otherHealthInsurance: v }))}</div>
      <label className="crew-dialog-check"><input type="checkbox" checked={facts.declarationHere} onChange={e => set({ declarationHere: e.target.checked })} /> Підпише prohlášení у вас (не в іншого роботодавця)</label>
      <label>Уже відпрацьовано за DPP у вас цього року, год<input type="number" min={0} max={300} value={facts.dppHoursThisYear} onChange={e => set({ dppHoursThisYear: Math.max(0, Number(e.target.value) || 0) })} /></label>
    </div>
    <div className="adv-grid">
      <div><span className="adv-q">Інструмент</span><span className="adv-radios">{(['company', 'worker'] as const).map(v => <label key={v}><input type="radio" name="tools" checked={equipment.tools === v} onChange={() => onEquipment({ ...equipment, tools: v })} />{v === 'company' ? 'фірми' : 'свій'}</label>)}</span>
        {equipment.tools === 'worker' && <label>Компенсація за знос, Kč/міс <small>без податку</small><input type="number" min={0} max={20000} value={equipment.ownToolsAllowance} onChange={e => onEquipment({ ...equipment, ownToolsAllowance: Math.max(0, Number(e.target.value) || 0) })} /></label>}</div>
      <div><span className="adv-q">Робочий одяг</span><span className="adv-radios">{(['company', 'worker'] as const).map(v => <label key={v}><input type="radio" name="clothing" checked={equipment.clothing === v} onChange={() => onEquipment({ ...equipment, clothing: v })} />{v === 'company' ? 'фірма купує' : 'купив сам'}</label>)}</span>
        <small>Засоби захисту (OOPP) працівникам завжди купує фірма.</small></div>
    </div>
    <details className="adv-osvc" open={chosen === 'osvc'}><summary>Тест незалежності для OSVČ · ризик: <b className={'risk-' + (svarc.level === 'low' ? 'ok' : svarc.level === 'medium' ? 'warn' : 'block')}>{svarc.level === 'low' ? 'низький' : svarc.level === 'medium' ? 'середній' : 'високий'}</b></summary>
      <div className="adv-checks">{OSVC_SIGNS.map(([k, label]) => <label key={k} className="crew-dialog-check"><input type="checkbox" checked={facts.osvc[k] === true} onChange={e => setOsvc({ [k]: e.target.checked })} /> {label}</label>)}</div>
      <span className="adv-q">Паушальне пасмо</span><span className="adv-radios">{([0, 1, 2, 3] as const).map(b => <label key={b}><input type="radio" name="band" checked={facts.osvc.pausalBand === b} onChange={() => setOsvc({ pausalBand: b })} />{b === 0 ? 'не знаю' : b + '.'}</label>)}</span>
    </details>
    {!rateCents ? <p className="adv-empty">Вкажіть ставку вище — і тут з’явиться порівняння.</p> :
    <table className="adv-table"><thead><tr><th>Форма</th><th>Отримає на руки</th><th>Коштує фірмі</th><th>Втрати на відрахування</th><th></th><th /></tr></thead>
      <tbody>{options.map(o => <tr key={o.kind} className={best?.kind === o.kind ? 'best' : undefined}>
        <td><b>{ENGAGEMENT_LABEL[o.kind as Engagement][0]}</b>{best?.kind === o.kind && <span className="adv-best">рекомендовано</span>}
          <ul>{o.reasons.map(r => <li key={r}>{REASON_LABEL[r][0]}</li>)}</ul></td>
        <td>{crowns(Math.round(o.workerNet) * 100)}</td><td>{crowns(Math.round(o.firmCost) * 100)}</td><td>{crowns(Math.round(o.wedge) * 100)}</td>
        <td><span className={RISK[o.risk][1]}>{RISK[o.risk][0]}</span></td>
        <td>{o.risk !== 'block' && <button type="button" className="home-btn" aria-pressed={chosen === o.kind} onClick={() => onPick(o.kind as Engagement)}>{chosen === o.kind ? 'Обрано' : 'Обрати'}</button>}</td>
      </tr>)}</tbody></table>}
  </fieldset>
}
