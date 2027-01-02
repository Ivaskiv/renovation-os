/* SUB-CABINET: the OSVČ subcontractor's page (mini-app / link) — what to do now, his money, his requests, his milestones.
   Layout follows the «Кабінет працівника — превʼю» design; the hourly blocks (shift, hours, advance) are for DPP/HPP only. */
import { currentMilestone, msTitle, subMoney, type WorkerView } from '../../domain/portal'

type Lang = 'cz' | 'ua'
const kc = (c: number) => Math.round(c / 100).toLocaleString('cs-CZ') + ' Kč'
const day = (iso: string) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.'

export function SubCabinet({ v, lang, today }: { v: WorkerView; lang: Lang; today: string }) {
  const L = (t: { ua: string; cz: string }) => lang === 'ua' ? t.ua : t.cz
  const ms = v.milestones ?? [], now = currentMilestone(ms), $ = subMoney(v.subs ?? []), req = v.requests ?? []
  const ST: Record<string, string> = { planned: L({ ua: 'заплановано', cz: 'plán' }), submitted: L({ ua: 'на перевірці', cz: 'ke kontrole' }), accepted: L({ ua: 'прийнято', cz: 'převzato' }), rejected: L({ ua: 'на доробку', cz: 'k dopracování' }),
    pending: L({ ua: 'чекає', cz: 'čeká' }), draft: L({ ua: 'чекає', cz: 'čeká' }), approved: L({ ua: 'погоджено', cz: 'schváleno' }), sent: L({ ua: 'у замовника', cz: 'u zákazníka' }), declined: L({ ua: 'відхилено', cz: 'zamítnuto' }) }
  const tone = (s: string) => s === 'accepted' || s === 'approved' ? 'pt-ok' : s === 'rejected' || s === 'declined' ? 'pt-reject' : 'pt-wait'
  const WHAT: Record<string, string> = { add: L({ ua: 'додати', cz: 'přidat' }), change: L({ ua: 'змінити', cz: 'změnit' }), remove: L({ ua: 'прибрати', cz: 'odebrat' }) }
  return <>
    <section className="pt-card">
      <p className="pt-muted">{v.company} · OSVČ</p>
      <h1>{L({ ua: 'Привіт', cz: 'Ahoj' })}, {v.name}</h1>
    </section>
    {now && <section className="pt-card pt-now">
      <p className="pt-label">{L({ ua: 'ЗАРАЗ', cz: 'TEĎ' })} · {L({ ua: 'етап', cz: 'etapa' })} {ms.indexOf(now) + 1} / {ms.length}</p>
      <b className="pt-now-title">{msTitle(now.title, lang)}</b>
      <span>{now.project}{now.address && <> · <a href={'https://maps.google.com/?q=' + encodeURIComponent(now.address)} target="_blank" rel="noreferrer">{now.address}</a></>}</span>
      <div className="pt-stats">
        <div><small>{L({ ua: 'Дедлайн', cz: 'Termín' })}</small><b>{now.due ? day(now.due) : '—'}{now.due && now.due < today ? ' ⚠' : ''}</b></div>
        <div><small>{L({ ua: 'За етап', cz: 'Za etapu' })}</small><b>{kc(now.price_cents)}</b></div>
        <div><small>{L({ ua: 'Стан', cz: 'Stav' })}</small><b>{ST[now.status]}</b></div>
      </div>
      <p className="pt-muted">{now.status === 'submitted' ? L({ ua: 'Власник перевіряє етап — напишу, щойно прийме.', cz: 'Majitel etapu kontroluje — napíšu, až ji převezme.' })
        : L({ ua: 'Готово? У боті натисніть «✅ Етап готовий» — власник прийме, і виставите фактуру.', cz: 'Hotovo? V botu klepněte «✅ Etapa hotová» — majitel ji převezme a vystavíte fakturu.' })}</p>
    </section>}
    {(v.subs ?? []).length > 0 && <section className="pt-card">
      <h2>{L({ ua: 'Гроші за підряд', cz: 'Peníze za subdodávku' })}</h2>
      <div className="pt-stats pt-stats-2">
        <div><small>{L({ ua: 'Ціна підряду', cz: 'Cena díla' })}</small><b>{kc($.price)}</b></div>
        <div><small>{L({ ua: 'Отримано', cz: 'Zaplaceno' })}</small><b>{kc($.paid)}</b></div>
        <div><small>{L({ ua: 'Виставлено, чекає оплати', cz: 'Fakturováno, čeká' })}</small><b>{kc($.invoiced)}</b></div>
        <div className="pt-stat-main"><small>{L({ ua: 'Лишилось', cz: 'Zbývá' })}</small><b>{kc($.left)}</b></div>
      </div>
      <p className="pt-muted">{L({ ua: 'Фактуру виставляєте після приймання етапу: у боті «🧾 Моя фактура».', cz: 'Fakturu vystavíte po převzetí etapy: v botu «🧾 Moje faktura».' })}</p>
    </section>}
    <section className="pt-card">
      <h2>{L({ ua: 'У боті', cz: 'V botu' })}</h2>
      <ul className="pt-actions-list">
        <li>✅ {L({ ua: 'Етап готовий', cz: 'Etapa hotová' })}</li><li>🧾 {L({ ua: 'Моя фактура', cz: 'Moje faktura' })}</li>
        <li>🔧 {L({ ua: 'Додаткова робота', cz: 'Vícepráce' })}</li><li>📋 {L({ ua: 'Мої етапи', cz: 'Moje etapy' })}</li>
      </ul>
    </section>
    {req.length > 0 && <section className="pt-card">
      <h2>{L({ ua: 'Мої запити', cz: 'Moje požadavky' })}</h2>
      <ul className="pt-req">{req.map((r, i) => <li key={i}><span>{r.kind === 'extra' ? '🔧 ' + r.what : '✏️ ' + (WHAT[r.what] ?? r.what)}: {r.text || '—'}</span><b className={tone(r.status)}>{ST[r.status] ?? r.status}</b></li>)}</ul>
    </section>}
    <section className="pt-card">
      <h2>{L({ ua: 'Етапи й дедлайни', cz: 'Etapy a termíny' })}</h2>
      <ul className="pt-days">{ms.map((m, i) => { const late = !!m.due && m.due < today && m.status !== 'accepted'
        return <li key={i} className={m.status === 'accepted' ? 'pt-free' : m === now ? 'pt-cur' : ''}><b>{m.due ? day(m.due) : '—'}</b><span><span className="pt-work">{i + 1}. {msTitle(m.title, lang)}<small>{kc(m.price_cents)} · {ST[m.status]}{late ? ' · ' + L({ ua: 'прострочено', cz: 'po termínu' }) : ''}</small></span></span></li> })}</ul>
    </section>
  </>
}
