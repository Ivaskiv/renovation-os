/* PROFIT-01 «Скільки лишається»: every work of the estimate — customer pays, hours at the crew's speed, worker gets,
   costs the company, left for the owner. Day norms are typed once and reused on every object (work_norms).
   All maths: src/domain/workProfit.ts. */
import { useEffect, useMemo, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { ObjectState } from '../../domain/objectScreen'
import { costForecast, num } from '../../domain/objectScreen'
import type { PayKind } from '../../domain/payroll'
import { crewAverage, employerFactor, normKey, profitSummary, rowProfit, suggestedNorm, SUGGESTED_RATE_KC, type ProfitWorker, type RowProfit, type VatMode } from '../../domain/workProfit'
import type { Invoice } from './useLifecycle'
import { DEMO_NORMS, isDemoName } from '../../domain/demoWorkspace'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; projectId: string; S: ObjectState; contractCents: number; taxMode: VatMode; invoices: Invoice[]; t: (s: string) => string }
type Row = Record<string, unknown>

const kc = (x: number | null) => x === null ? '—' : Math.round(x).toLocaleString('cs-CZ') + ' Kč'
const num1 = (x: number | null) => x === null ? '—' : (Math.round(x * 10) / 10).toLocaleString('cs-CZ')
const whoKey = (projectId: string) => 'ros-profit-who:' + projectId
const read = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }

export function ProfitCard({ client, tenantId, projectId, S, contractCents, taxMode, invoices, t }: Props) {
  const [workers, setWorkers] = useState<ProfitWorker[] | null>(null)
  const [onSite, setOnSite] = useState<string[]>([])
  const [norms, setNorms] = useState<Record<string, number>>({})
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [who, setWho] = useState(() => read(whoKey(projectId)))
  const [msg, setMsg] = useState('')
  const [year] = useState(() => new Date().getFullYear())
  const demoObject = isDemoName(S.project.name)

  useEffect(() => {
    let live = true
    Promise.all([
      client.from('crew_members').select('id,name,hourly_rate_cents,speed,engagement,active,is_demo').eq('tenant_id', tenantId),
      client.from('crew_assignments').select('member_id').eq('tenant_id', tenantId).eq('project_id', projectId),
      client.from('work_norms').select('key,per_day').eq('tenant_id', tenantId),
    ]).then(([m, a, w]) => {
      if (!live) return
      /* ДЕМО workers count only on the ДЕМО object; a real object never takes their rate or speed. */
      setWorkers(((m.data ?? []) as Row[]).filter(r => r.active !== false && (!r.is_demo || demoObject)).map(r => ({ id: String(r.id), name: String(r.name), rateKc: r.hourly_rate_cents ? Number(r.hourly_rate_cents) / 100 : null,
        speed: Number(r.speed ?? 1) || 1, kind: (r.engagement ? String(r.engagement) : 'unset') as PayKind })))
      setOnSite([...new Set(((a.data ?? []) as Row[]).map(r => String(r.member_id)))])
      setNorms(Object.fromEntries(((w.data ?? []) as Row[]).map(r => [String(r.key), Number(r.per_day)])))
      if (w.error) setMsg(t('Норми ще не збережуться: базу треба оновити.'))
    })
    return () => { live = false }
  }, [client, tenantId, projectId, t, demoObject])

  const crew = useMemo(() => {
    const all = workers ?? []
    const picked = all.find(w => w.id === who)
    if (picked) { const rate = picked.rateKc ?? SUGGESTED_RATE_KC; return { label: picked.name, who: { rateKc: rate, costPerHour: rate * employerFactor(picked.kind, year), speed: picked.speed }, rateSuggested: !picked.rateKc } }
    const site = all.filter(w => onSite.includes(w.id)), list = site.length ? site : all
    const avg = crewAverage(list, year)
    /* VALUES-01: no rates yet → count with a typical rate (marked as a suggestion) instead of an empty table. */
    const counted = avg.rateKc ? avg : { ...avg, rateKc: SUGGESTED_RATE_KC, costPerHour: SUGGESTED_RATE_KC }
    return { label: (site.length ? t('бригада об’єкта') : t('уся бригада')) + ` (${avg.size})`, who: counted, rateSuggested: !avg.rateKc }
  }, [workers, who, onSite, year, t])

  /* SIMPLE-01: rows the crew does not do itself are not counted by norms — material purchase, and the trade a signed
     subcontract covers (its price is already a labour cost row «🔧 OSVČ …»). Only the crew's own work gets norms. */
  const scLabor = S.costs.labor.rows.reduce((s, r) => s + (r.payer === 'we' && r.name.startsWith('🔧 OSVČ') ? num(r.amount) : 0), 0)
  const notCrew = (g: string) => /матеріал|materiál|закупівл|nákup/i.test(g) || (scLabor > 0 && /електр|elektr/i.test(g))
  const inputs = S.groups.filter(g => !notCrew(g.name)).flatMap(g => g.rows.map(r => ({ id: r.id, group: g.name, name: r.name, qty: r.qty, unit: r.unit, price: r.price })))
  const outside = S.groups.filter(g => notCrew(g.name)).reduce((s, g) => s + g.rows.reduce((a, r) => a + num(r.price) * (String(r.qty).trim() === '' ? 1 : num(r.qty)), 0), 0)
  const keyOf = (r: (typeof inputs)[number]) => normKey(r.name, r.unit, r.unit === 'паушально' || String(r.qty).trim() === '')
  /* ДЕМО uses its own norms and never writes to the company's norms. */
  /* Norm: what the owner typed → the company's saved norm → a typical norm for this kind of work (marked «типова»).
     ДЕМО uses its own norms and never writes to the company's norms. */
  const demo = isDemoName(S.project.name)
  const typicalOf = (r: (typeof inputs)[number]) => suggestedNorm(r.name, r.unit, r.unit === 'паушально' || String(r.qty).trim() === '')
  const normOf = (k: string, r: (typeof inputs)[number]) => demo ? DEMO_NORMS[k] ?? typicalOf(r) : norms[k] ?? typicalOf(r)
  const isTypical = (k: string, r: (typeof inputs)[number]) => typed[k] === undefined && (demo ? DEMO_NORMS[k] === undefined : norms[k] === undefined) && typicalOf(r) !== null
  const rows: RowProfit[] = inputs.map(r => { const k = keyOf(r), v = typed[k]; return rowProfit(r, v !== undefined ? num(v) || null : normOf(k, r), crew.who) })
  const typicalCount = inputs.filter(r => isTypical(keyOf(r), r)).length
  const F = costForecast(S)
  const laborInCosts = S.costs.labor.rows.reduce((s, r) => s + (r.payer === 'we' && num(r.amount) > 0 ? num(r.amount) : 0), 0)
  const other = Math.max(0, F.known / 100 - (laborInCosts - scLabor))
  const sum = profitSummary(rows, contractCents / 100, other, taxMode)
  const [openTable, setOpenTable] = useState(false)
  const live = invoices.filter(i => i.status !== 'cancelled'), issued = live.reduce((s, i) => s + i.amount_cents / 100, 0), paid = live.filter(i => i.status === 'paid').reduce((s, i) => s + i.amount_cents / 100, 0)

  async function saveNorm(k: string) {
    const v = typed[k]; if (v === undefined || demo) return
    const x = num(v)
    const norms = client.from('work_norms') as unknown as { upsert: (v: Row) => PromiseLike<{ error: unknown }>; delete: () => { eq: (c: string, v: string) => { eq: (c: string, v: string) => PromiseLike<{ error: unknown }> } } }
    const r = x > 0 ? await norms.upsert({ tenant_id: tenantId, key: k, per_day: Math.round(x * 100) / 100 })
      : await norms.delete().eq('tenant_id', tenantId).eq('key', k)
    if (r.error) { setMsg(t('Не вдалося зберегти норму. Спробуйте ще раз.')); return }
    setNorms(n => { const next = { ...n }; if (x > 0) next[k] = Math.round(x * 100) / 100; else delete next[k]; return next })
    setTyped(m => { const next = { ...m }; delete next[k]; return next })
    setMsg(t('Норму збережено — вона підставиться в усіх об’єктах.'))
  }
  /* VALUES-01: one click turns all suggested norms into the company's own (saved for every object). */
  async function acceptAll() {
    if (demo) return
    const list = inputs.filter(r => isTypical(keyOf(r), r)).map(r => ({ tenant_id: tenantId, key: keyOf(r), per_day: typicalOf(r) }))
    if (!list.length) return
    const table = client.from('work_norms') as unknown as { upsert: (v: Row[]) => PromiseLike<{ error: unknown }> }
    const r = await table.upsert(list)
    if (r.error) { setMsg(t('Не вдалося зберегти норму. Спробуйте ще раз.')); return }
    setNorms(n => ({ ...n, ...Object.fromEntries(list.map(x => [x.key, x.per_day])) }))
    setMsg(t('Пропозиції прийнято — норми збережено для всіх об’єктів.'))
  }
  function pick(id: string) { setWho(id); try { localStorage.setItem(whoKey(projectId), id) } catch { /* private mode */ } }

  const shown = rows.filter(r => r.status !== 'skip')
  /* SIMPLE-01: no HPP contributions → «Працівнику» and «Коштує вам» are the same number; show it once. */
  const same = shown.every(r => Math.abs((r.pay ?? 0) - (r.cost ?? 0)) < 1)
  const groups = [...new Set(shown.map(r => r.group))]
  return <section className="card profit" id="sec-profit" aria-labelledby="profit-title">
    <div className="profit-head"><div><h2 id="profit-title">{t('Скільки лишається')}</h2>
      <p className="profit-lead">{t('По кожній роботі: що платить клієнт, скільки годин за швидкістю бригади, скільки отримає працівник, скільки це коштує вам і скільки лишається. Норму «за день» вписуєте один раз — вона працює в усіх об’єктах.')}</p></div>
      <label className="profit-who">{t('Хто робить')}<select value={who} onChange={e => pick(e.target.value)}>
        <option value="">{crew.label && !who ? crew.label : t('бригада об’єкта (середнє)')}</option>
        {(workers ?? []).map(w => <option key={w.id} value={w.id}>{w.name}{w.rateKc ? ` · ${w.rateKc} Kč/год` : ''}{w.speed !== 1 ? ` · ×${w.speed}` : ''}</option>)}</select></label></div>
    {workers && crew.rateSuggested && <p className="profit-warn">{t('Ставки ще немає — рахую за типовою ставкою') + ` ${SUGGESTED_RATE_KC} Kč/` + t('год') + '. ' + t('Свою ставку вкажіть у профілі працівника: «Бригада» → «Профіль».')}</p>}
    {shown.length > 0 && <button type="button" className="btn sm" aria-expanded={openTable} onClick={() => setOpenTable(o => !o)}>{openTable ? t('Сховати розрахунок по роботах') : t('Показати розрахунок по роботах') + ` (${shown.length})`}</button>}
    {!openTable ? null : shown.length === 0 ? <p className="profit-empty">{t('Додайте в кошторис роботи з ціною й кількістю — тут з’явиться розрахунок.')}</p> :
      <div className="profit-scroll"><table className="profit-table">
        <thead><tr><th scope="col">{t('Робота')}</th><th scope="col">{t('Обсяг')}</th><th scope="col">{t('Клієнт платить')}</th><th scope="col">{t('Норма за день')}</th><th scope="col">{t('Годин')}</th><th scope="col">{t('Працівнику')}</th>{!same && <th scope="col">{t('Коштує вам')}</th>}<th scope="col">{t('Лишається')}</th></tr></thead>
        {groups.map(g => <tbody key={g}>{g && <tr className="profit-group"><th colSpan={same ? 7 : 8} scope="rowgroup">{g}</th></tr>}
          {shown.filter(r => r.group === g).map(r => { const src = inputs.find(i => i.id === r.id)!, k = keyOf(src), typical = isTypical(k, src)
            return <tr key={r.id} className={'profit-' + r.status}>
              <th scope="row" data-label={t('Робота')}>{r.name || '—'}{(r.status === 'loss' || r.status === 'thin') && r.minNorm !== null && r.maxRate !== null &&
                <small>{t('Щоб не в мінус')}: {t('норма від')} {num1(r.minNorm)} {r.unit}/{t('день')} {t('або ставка до')} {Math.floor(r.maxRate)} Kč/{t('год')}</small>}</th>
              <td data-label={t('Обсяг')}>{r.lump ? t('паушально') : `${num1(r.qty)} ${r.unit}`}</td>
              <td data-label={t('Клієнт платить')}>{kc(r.revenue)}{!r.lump && <small>{kc(r.revenue / r.qty)}/{r.unit}</small>}</td>
              <td data-label={t('Норма за день')}><input className={'profit-norm' + (r.status === 'no_norm' ? ' need' : typical ? ' typical' : '')} inputMode="decimal" aria-label={t('Норма за день') + ': ' + r.name}
                value={typed[k] ?? (r.norm ?? '').toString().replace('.', ',')} placeholder={t('вкажіть')} title={typical ? t('Типова норма. Впишіть свою — вона збережеться для всіх об’єктів.') : undefined}
                onChange={e => setTyped(m => ({ ...m, [k]: e.target.value }))} onBlur={() => void saveNorm(k)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
                <small>{r.lump ? t('днів на всю роботу') : r.unit + '/' + t('день')}{typical ? ' · ' + t('пропозиція') : ''}</small></td>
              <td data-label={t('Годин')}>{num1(r.hours)}</td>
              <td data-label={t('Працівнику')}>{kc(r.pay)}</td>
              {!same && <td data-label={t('Коштує вам')}>{kc(r.cost)}</td>}
              <td data-label={t('Лишається')} className="profit-left"><b>{kc(r.left)}</b>{r.leftPct !== null && <small>{Math.round(r.leftPct)} %{r.leftPerUnit !== null ? ` · ${kc(r.leftPerUnit)}/${r.unit}` : ''}</small>}
                {r.status === 'no_norm' && <small>{t('вкажіть норму')}</small>}{r.status === 'no_rate' && <small>{t('немає ставки')}</small>}</td></tr> })}</tbody>)}
      </table></div>}
    {openTable && typicalCount > 0 && <p className="profit-typical">{t('Жовті числа — мої пропозиції, щоб рахунок був одразу. Поправте, де ваша бригада робить інакше, або прийміть усі.')} ({typicalCount}){!demo && <> <button type="button" className="home-btn profit-accept" onClick={() => void acceptAll()}>{t('Прийняти всі пропозиції')}</button></>}</p>}
    <div className="profit-sum">
      <dl>
        <div><dt>{t('Клієнт платить (ціна договору)')}</dt><dd>{kc(sum.price)}</dd></div>
        {sum.vatRate > 0 && <div><dt>{t('ПДВ')} {Math.round(sum.vatRate * 100)} % — {t('не ваші гроші, віддаєте державі')}</dt><dd>{kc(sum.vat)}</dd></div>}
        {sum.vatRate > 0 && <div><dt>{t('Сума рахунків клієнту з ПДВ')}</dt><dd>{kc(sum.invoiceTotal)}</dd></div>}
        <div><dt>{t('Працівникам (ставка × години)')}</dt><dd>{kc(sum.pay)}</dd></div>
        {Math.abs(sum.labor - sum.pay) >= 1 && <div><dt>{t('Праця коштує вам (з внесками за HPP)')}</dt><dd>{kc(sum.labor)}</dd></div>}
        <div><dt>{t('Матеріали та інші витрати (з «Мої витрати»)')}</dt><dd>{kc(sum.other)}{!F.complete && <small>{t('ще не все вказано')}</small>}</dd></div>
        <div className="profit-total"><dt>{t('Лишається вам до податків')}</dt><dd>{sum.left === null ? '—' : kc(sum.left)}{sum.leftPct !== null && <small>{Math.round(sum.leftPct)} %</small>}</dd></div>
      </dl>
      {contractCents > 0 && Math.abs(sum.rowsRevenue - sum.price) >= 1 && <p className="profit-note">{t('Роботи в кошторисі разом')} {kc(sum.rowsRevenue)}, {t('ціна договору')} {kc(sum.price)}. {t('Підсумок рахую за ціною договору.')}</p>}
      {sum.missing > 0 && <p className="profit-warn">{t('Не пораховано робіт')}: {sum.missing} ({kc(sum.missingRevenue)}). {t('Вкажіть норму за день — підсумок з’явиться.')}</p>}
      {outside > 0 && <p className="profit-note">{t('Не за нормами бригади')}: {kc(outside)} — {t('матеріал і роботи підрядника; їх вартість — у «Мої витрати»')}{scLabor > 0 ? ` (${t('підряд')} ${kc(scLabor)})` : ''}.</p>}
      {sum.loss > 0 && <p className="profit-warn">{t('Збиткових робіт')}: {sum.loss}. {t('Під ними підказка, яка норма або ставка виведе в нуль.')}</p>}
      <p className="profit-note">{t('Рахунки клієнту')}: {t('виставлено')} {kc(issued)}, {t('оплачено')} {kc(paid)}, {t('ще виставити')} {kc(Math.max(0, sum.price - issued))}.</p>
      <p className="profit-note">{t('Податок з прибутку залежить від вашої форми (OSVČ чи s.r.o.) — його додамо наступним кроком.')}</p>
    </div>
    {msg && <p className="profit-msg" role="status">{msg}</p>}
  </section>
}
