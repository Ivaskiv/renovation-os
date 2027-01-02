/* SUB-CABINET: the OSVČ subcontractor's page (mini-app / link) — what to do now, his money, his requests, his milestones.
   Layout follows the «Кабінет працівника — превʼю» design; the hourly blocks (shift, hours, advance) are for DPP/HPP only. */
import { useState } from 'react'
import { currentMilestone, msTitle, subMoney, type WorkerView } from '../../domain/portal'
import type { Call } from './portalApi'
import { SubInvoices } from './SubInvoices'

type Lang = 'cz' | 'ua'
const kc = (c: number) => Math.round(c / 100).toLocaleString('cs-CZ') + ' Kč'
const day = (iso: string) => Number(iso.slice(8, 10)) + '. ' + Number(iso.slice(5, 7)) + '.'

export function SubCabinet({ v, lang, today, session, call, reload }: { v: WorkerView; lang: Lang; today: string; session: string; call: Call; reload: () => void }) {
  const L = (t: { ua: string; cz: string }) => lang === 'ua' ? t.ua : t.cz
  const ms = v.milestones ?? [], now = currentMilestone(ms), $ = subMoney(v.subs ?? []), req = v.requests ?? []
  const ST: Record<string, string> = { planned: L({ ua: 'заплановано', cz: 'plán' }), submitted: L({ ua: 'на перевірці', cz: 'ke kontrole' }), accepted: L({ ua: 'прийнято', cz: 'převzato' }), rejected: L({ ua: 'на доробку', cz: 'k dopracování' }),
    pending: L({ ua: 'чекає', cz: 'čeká' }), draft: L({ ua: 'чекає', cz: 'čeká' }), approved: L({ ua: 'погоджено', cz: 'schváleno' }), sent: L({ ua: 'у замовника', cz: 'u zákazníka' }), declined: L({ ua: 'відхилено', cz: 'zamítnuto' }) }
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [extra, setExtra] = useState(false), [title, setTitle] = useState(''), [sum, setSum] = useState(''), [inv, setInv] = useState(false), [num, setNum] = useState('')
  const toBill = ms.filter(m => m.status === 'accepted' && !m.billed), [billMs, setBillMs] = useState('')
  const sub = (v.subs ?? []).find(x => x.status === 'in_progress' || x.status === 'agreed')
    const [shift, setShift] = useState(false), [sDue, setSDue] = useState(''), [sWhy, setSWhy] = useState('')
  /* SHIFT-01: force majeure — ask the owner to move the deadline; later stages move by the same days after his yes. */
  async function askShift(id: string | undefined) {
    if (!id || busy || !sDue || !sWhy.trim()) return
    setBusy(true); setNote('')
    const r = await call({ action: 'sc_shift', session, id, due: sDue, reason: sWhy.trim() }).catch(() => ({ status: 'error' }))
    setBusy(false)
    const st = String(r.status ?? 'error')
    setNote(st === 'sent' ? L({ ua: '📨 Запит надіслано власнику. Відповідь прийде в боті.', cz: '📨 Žádost odeslána majiteli. Odpověď přijde v botu.' })
      : st === 'invalid' ? L({ ua: 'Вкажіть нову дату (не в минулому) і причину.', cz: 'Zadejte nové datum (ne v minulosti) a důvod.' })
      : L({ ua: 'Не вдалося. Спробуйте ще раз.', cz: 'Nepodařilo se. Zkuste znovu.' }))
    if (st === 'sent') { setShift(false); setSWhy(''); reload() }
  }
  const ANSWER: Record<string, { ua: string; cz: string }> = {
    ok: { ua: '✅ Надіслано власнику. Він перевірить і відповість у боті.', cz: '✅ Odesláno majiteli. Zkontroluje a odpoví v botu.' },
    not_started: { ua: 'Роботи ще не почато: замовник має погодити кошторис.', cz: 'Práce ještě nezačaly: zákazník musí schválit rozpočet.' },
    not_linked: { ua: 'Спершу підключіть Telegram: відкрийте запрошення від власника.', cz: 'Nejdřív připojte Telegram: otevřete pozvánku od majitele.' },
    preview: { ua: 'Це перегляд — дії вимкнено.', cz: 'Toto je náhled — akce jsou vypnuté.' },
    already: { ua: 'Це вже надіслано раніше.', cz: 'Už odesláno dříve.' },
    bad_number: { ua: 'Напишіть номер фактури (до 40 знаків).', cz: 'Napište číslo faktury (do 40 znaků).' },
    not_accepted: { ua: 'Фактуру можна лише за прийнятий етап.', cz: 'Fakturovat lze jen převzatou etapu.' },
  }
  async function act(kind: 'ready' | 'extra' | 'invoice', id: string | undefined, more: Record<string, unknown> = {}) {
    if (!id || busy) return
    setBusy(true); setNote('')
    const r = await call({ action: 'sc', session, kind, id, ...more }).catch(() => ({ status: 'error' }))
    setBusy(false)
    const st = String(r.status ?? 'error'), a = ANSWER[st === 'submitted' || st === 'sent' ? 'ok' : st]
    setNote(a ? L(a) : L({ ua: 'Не вдалося. Спробуйте ще раз або в боті.', cz: 'Nepodařilo se. Zkuste znovu nebo v botu.' }))
    if (st === 'ok' || st === 'submitted' || st === 'sent') { setExtra(false); setInv(false); setTitle(''); setSum(''); setNum(''); reload() }
  }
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
        : L({ ua: 'Готово? Натисніть «✅ Етап готовий» — власник перевірить і прийме, тоді виставите фактуру.', cz: 'Hotovo? Klepněte «✅ Etapa hotová» — majitel zkontroluje a převezme, pak vystavíte fakturu.' })}</p>
      {(now.status === 'planned' || now.status === 'rejected') && <button type="button" className="pt-primary" disabled={busy} onClick={() => void act('ready', now.id)}>✅ {L({ ua: 'Етап готовий', cz: 'Etapa hotová' })}</button>}
      {now.proposed_due ? <p className="pt-muted">⏳ {L({ ua: 'Запит перенести дедлайн на', cz: 'Žádost o posun termínu na' })} {day(now.proposed_due)} — {L({ ua: 'чекає власника', cz: 'čeká na majitele' })}</p>
        : now.status !== 'accepted' && <button type="button" className="pt-link" aria-expanded={shift} onClick={() => setShift(x => !x)}>📅 {L({ ua: 'Не встигаю — перенести дедлайн', cz: 'Nestihnu — posunout termín' })}</button>}
      {shift && !now.proposed_due && <div className="pt-extra">
        <input className="pt-input" type="date" value={sDue} min={today} onChange={e => setSDue(e.target.value)} aria-label={L({ ua: 'Нова дата', cz: 'Nové datum' })} />
        <input className="pt-input" value={sWhy} onChange={e => setSWhy(e.target.value)} maxLength={300} placeholder={L({ ua: 'Причина: хворію, немає матеріалу, не пустили на об’єкт…', cz: 'Důvod: nemoc, chybí materiál, nepustili na stavbu…' })} />
        <button type="button" className="pt-primary" disabled={busy || !sDue || !sWhy.trim()} onClick={() => void askShift(now.id)}>📨 {L({ ua: 'Попросити власника', cz: 'Požádat majitele' })}</button>
        <p className="pt-muted">{L({ ua: 'Після «так» власника наступні етапи зсунуться на стільки ж днів.', cz: 'Po souhlasu majitele se další etapy posunou o stejný počet dní.' })}</p>
      </div>}
      {note && <p className="pt-muted" role="status">{note}</p>}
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
      <h2>{L({ ua: 'Дії', cz: 'Akce' })}</h2>
      <div className="pt-actions-list">
        <button type="button" disabled={busy || !now || !(now.status === 'planned' || now.status === 'rejected')} onClick={() => void act('ready', now?.id)}>✅ {L({ ua: 'Етап готовий', cz: 'Etapa hotová' })}</button>
        <button type="button" disabled={!toBill.length} title={toBill.length ? '' : L({ ua: 'Спершу власник має прийняти етап', cz: 'Majitel musí nejdřív převzít etapu' })} onClick={() => { setInv(x => !x); setExtra(false); setBillMs(toBill[0]?.id ?? '') }}>🧾 {L({ ua: 'Моя фактура', cz: 'Moje faktura' })}</button>
        <button type="button" disabled={!sub} onClick={() => { setExtra(x => !x); setInv(false) }}>🔧 {L({ ua: 'Додаткова робота', cz: 'Vícepráce' })}</button>
        <button type="button" onClick={() => document.getElementById('pt-ms')?.scrollIntoView({ behavior: 'smooth' })}>📋 {L({ ua: 'Мої етапи', cz: 'Moje etapy' })}</button>
      </div>
      {extra && sub && <div className="pt-extra">
        <input className="pt-input" value={title} onChange={e => setTitle(e.target.value)} maxLength={200} placeholder={L({ ua: 'Що треба зробити додатково', cz: 'Co je potřeba udělat navíc' })} />
        <input className="pt-input" value={sum} onChange={e => setSum(e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder={L({ ua: 'Ціна вашої роботи, Kč', cz: 'Cena vaší práce, Kč' })} />
        <button type="button" className="pt-primary" disabled={busy || !title.trim() || !Number(sum)} onClick={() => void act('extra', sub.id, { title: title.trim(), amount_cents: Number(sum) * 100 })}>📨 {L({ ua: 'Надіслати власнику', cz: 'Odeslat majiteli' })}</button>
        <p className="pt-muted">{L({ ua: 'Почніть цю роботу лише після «так» власника і замовника — інакше її можуть не оплатити.', cz: 'S prací začněte až po souhlasu majitele a zákazníka — jinak nemusí být zaplacena.' })}</p>
      </div>}
      {inv && toBill.length > 0 && <div className="pt-extra">
        <select className="pt-input" value={billMs} onChange={e => setBillMs(e.target.value)}>{toBill.map(m => <option key={m.id} value={m.id}>{msTitle(m.title, lang)} · {kc(m.price_cents)}</option>)}</select>
        <input className="pt-input" value={num} onChange={e => setNum(e.target.value)} maxLength={40} placeholder={L({ ua: 'Номер вашої фактури', cz: 'Číslo vaší faktury' })} />
        <button type="button" className="pt-primary" disabled={busy || !num.trim() || !billMs} onClick={() => void act('invoice', billMs, { title: num.trim() })}>🧾 {L({ ua: 'Надіслати фактуру', cz: 'Odeslat fakturu' })}</button>
        <p className="pt-muted">{L({ ua: 'Суму беру з договору, строк оплати — 14 днів. Саму фактуру (PDF) надішліть власнику як завжди.', cz: 'Částku beru ze smlouvy, splatnost 14 dní. Samotnou fakturu (PDF) pošlete majiteli jako obvykle.' })}</p>
      </div>}
      {note && !now && <p className="pt-muted" role="status">{note}</p>}
    </section>
    <SubInvoices v={v} lang={lang} session={session} call={call} reload={reload} />
    {req.length > 0 && <section className="pt-card">
      <h2>{L({ ua: 'Мої запити', cz: 'Moje požadavky' })}</h2>
      <ul className="pt-req">{req.map((r, i) => <li key={i}><span>{r.kind === 'extra' ? '🔧 ' + r.what : '✏️ ' + (WHAT[r.what] ?? r.what)}: {r.text || '—'}</span><b className={tone(r.status)}>{ST[r.status] ?? r.status}</b></li>)}</ul>
    </section>}
    <section className="pt-card" id="pt-ms">
      <h2>{L({ ua: 'Етапи й дедлайни', cz: 'Etapy a termíny' })}</h2>
      <ul className="pt-days">{ms.map((m, i) => { const late = !!m.due && m.due < today && m.status !== 'accepted'
        return <li key={i} className={m.status === 'accepted' ? 'pt-free' : m === now ? 'pt-cur' : ''}><b>{m.due ? day(m.due) : '—'}</b><span><span className="pt-work">{i + 1}. {msTitle(m.title, lang)}<small>{kc(m.price_cents)} · {ST[m.status]}{late ? ' · ' + L({ ua: 'прострочено', cz: 'po termínu' }) : ''}</small></span></span></li> })}</ul>
    </section>
  </>
}
