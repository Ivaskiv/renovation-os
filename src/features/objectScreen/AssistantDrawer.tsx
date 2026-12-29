import { objectUserTerms, translateObjectCopy, translateAssistantHtml } from '../../domain/i18n/objectCopy'
import { useT } from '../../shared/i18n/useT'
import checkIcon from '../../../references/renovation-ai-assistant-png.png'
import { useEffect, useRef } from 'react'
import { HELP, STAGE_CZ, TOURS, assistantNotes, facts, ownerBrief, ownerBriefText, type Lang, type ObjectState, type Readiness } from '../../domain/objectScreen'
import { BLOCKED } from './constants'
import type { ChatMsg } from './types'

export function Drawer({ n, S, R, saved, dirty, lang, setLang, chat, chatText, setChatText, sendChat, close, openDrawer, go, startTour }: { n: number; S: ObjectState; R: Readiness; saved: ObjectState; dirty: boolean; lang: Lang; setLang: (lang: Lang) => void; chat: ChatMsg[]; chatText: string; setChatText: (value: string) => void; sendChat: (q?: string) => void; close: () => void; openDrawer: (n: number) => void; go: (id: string) => void; startTour: (id: string) => void }) {
  const t = useT(lang)
  const cz = lang === 'cz', L = (u: string, c: string) => t(cz ? c : u)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.querySelector<HTMLElement>('.x')?.focus() }, [n])
  const langSeg = <div className="seg lang" role="radiogroup" aria-label={t(L('Мова підказок', 'Jazyk nápovědy'))}>{([['ua', 'UA'], ['cz', 'CZ']] as const).map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={lang === v} onClick={() => setLang(v)}>{l}</button>)}</div>
  const head = <button className="icon x" type="button" aria-label={t(L('Закрити', 'Zavřít'))} onClick={close}>×</button>
  const ai = <div className="note"><span>ℹ</span><span>{L('Помічник нічого не змінює в даних: лише пояснює й веде до потрібного поля. Відповіді складені з цифр вашого об\'єкта за фіксованими правилами; модель не викликається.', 'Asistent nic nemění v datech: jen vysvětluje a vede k poli. Odpovědi vznikají z čísel vaší zakázky podle pevných pravidel; model se nevolá.')}</span></div>
  const privacy = <div className="msg">{L('Помічникові передаються: ID об\'єкта, номер і статус перевірки, підсумки. Імена, контакти й платіжні дані не передаються.', 'Asistentovi se předává: ID zakázky, číslo a stav kontroly, součty. Jména, kontakty a platební údaje se nepředávají.')}</div>
  const av = <img className="av" src={checkIcon} alt="" width={38} height={38} />
  const brief = <OwnerBriefView S={saved} lang={lang} dirty={dirty} go={go} />
  if (!n) {
    const cur = R.stages.filter(x => x.cur)[0], notes = assistantNotes(S, R, lang)
    return <div className="drawer" role="dialog" aria-label={t(L('Помічник', 'Asistent'))} data-component="AssistantDrawer" ref={ref}>{head}<div className="dr-h">{av}<h3>{cz ? 'Metrinka' : 'Рулетка'}</h3></div>{langSeg}
      <p style={{ marginTop: 12 }}>{L('Бачу ваш об\'єкт: що не зведено, де ризик, що робити далі. Рішення завжди за вами.', 'Vidím vaši zakázku: co nesedí, kde je riziko, co dál. Rozhodnutí je vždy na vás.')}</p>
      {cur && <div className="note"><span>●</span><span>{L('Поточний етап: ', 'Aktuální etapa: ')}{cur.id}. {t(cz ? STAGE_CZ[cur.id] : cur.name)}</span></div>}
      {notes.length ? <><h4>{t('🔔 Зауваження помічника (' + notes.length + ')')}</h4><ul className="notes">{notes.map((x, i) => <li key={i} className={x.sev}><span>{x.t}</span><button className="btn link" type="button" onClick={() => go(x.go)}>{t("Перейти")}</button></li>)}</ul></> : <div className="note ok"><span>✓</span><span>{t("Зауважень немає.")}</span></div>}
      <Chat language={lang} S={S} R={R} chat={chat} chatText={chatText} setChatText={setChatText} sendChat={sendChat} go={go} startTour={startTour} />
      <h4>{t("Провести мене")}</h4><div className="chips">{TOURS.map(x => <button key={x.id} className="chip" type="button" onClick={() => startTour(x.id)}>{t(x.t)}</button>)}</div>
      {brief}
      <h4>{L('Перевірки', 'Kontroly')}</h4><div className="qlist">{[1, 2, 3, 4, 5, 6, 7].map(k => { const ok = R.c[k].ok; return <button key={k} className="qrow" type="button" onClick={() => openDrawer(k)}><span className={'dot' + (ok ? ' ok' : '')}></span><span>{k}. {t(HELP[k][lang].t)}</span><small>{t(ok ? L('виконано', 'hotovo') : L('не завершено', 'nedokončeno'))}</small></button> })}</div>
      {ai}{privacy}</div>
  }
  const h = HELP[n][lang], c = R.c[n]
  return <div className="drawer" role="dialog" aria-label={t(L('Підказка помічника', 'Nápověda asistenta'))} data-component="AssistantDrawer" ref={ref}>{head}
    <div className="dr-h">{av}<div><h3>{n}. {t(h.t)}</h3><div className="msg" style={{ margin: 0 }}>{L('Перевірка ', 'Kontrola ')}{n} / 7</div></div></div>{langSeg}
    <div className={'note ' + (c.ok ? 'ok' : 'warn')} style={{ marginTop: 12 }}><span>{c.ok ? '✓' : '●'}</span><span>{L('Зараз: ', 'Nyní: ')}{t(c.ok ? L('виконано', 'hotovo') : L('не завершено', 'nedokončeno'))}{cz ? '' : ' · ' + t(c.detail)}</span></div>
    <h4>{L('Що це', 'Co to je')}</h4><p>{t(h.what)}</p><h4>{L('Що ввести', 'Co zadat')}</h4><p>{t(h.enter)}</p><h4>{L('Де натиснути', 'Kde kliknout')}</h4><p>{t(h.click)}</p>
    <div style={{ marginTop: 8 }}><button className="btn sm" type="button" onClick={() => go(HELP[n].show)}>{L('Показати де', 'Ukázat kde')}</button></div>
    <h4>{L('Що видно з ваших даних', 'Co je vidět z vašich dat')}</h4><ul className="facts">{facts(n, R, lang, S).map((x, i) => <li key={i}>{translateObjectCopy(x, t, objectUserTerms(S))}</li>)}</ul>{(n === 4 || n === 5) && brief}
    <h4>{L('Що далі', 'Co dál')}</h4><p>{t(h.next)}</p>{h.limit && <div className="note warn"><span>⚠</span><span>{t(h.limit)}</span></div>}
    {ai}{privacy}<div style={{ marginTop: 12 }}><button className="btn link" type="button" onClick={() => openDrawer(0)}>← {L('Усі перевірки', 'Všechny kontroly')}</button></div></div>
}

function OwnerBriefView({ S, lang, dirty, go }: { S: ObjectState; lang: Lang; dirty: boolean; go: (id: string) => void }) {
  const t = useT(lang)
  const cz = lang === 'cz', L = (u: string, c: string) => t(cz ? c : u)
  const text = ownerBriefText(ownerBrief(S), lang)
  const list = (items: string[]) => <ul className="facts">{items.map((x, i) => <li key={i}>{translateObjectCopy(x, t, objectUserTerms(S))}</li>)}</ul>
  return <div className="brief" data-component="OwnerBrief"><h4>{L('Аналіз для рішення', 'Analýza pro rozhodnutí')}</h4>
    {dirty && <div className="note warn"><span>⚠</span><span>{L('Аналіз за збереженими даними. Є незбережені зміни: натисніть «Зберегти», щоб вони потрапили в аналіз.', 'Analýza vychází z uložených dat. Jsou neuložené změny: stiskněte „Uložit“, aby se do analýzy dostaly.')}</span></div>}
    <div className="bk">{L('Чи вкладаємось', 'Vejdeme se')}</div>{list(text.verdict)}
    <div className="bk">{L('Скільки лишається', 'Kolik zbývá')}</div>{list(text.room)}
    <div className="bk">{L('Відомо', 'Známo')}</div>{list(text.known)}
    <div className="bk">{L('Треба уточнити', 'Je třeba upřesnit')}</div>{list(text.clar)}
    <div className="decision"><small>{L('Одне рішення зараз', 'Jedno rozhodnutí teď')}</small><b>{translateObjectCopy(text.decision, t, objectUserTerms(S))}</b><button className="btn primary sm" type="button" onClick={() => go(text.go)}>{L('Перейти', 'Přejít')}</button></div></div>
}
/* Portfolio chips («Які ставби не оплачено?», «Де є плитка?») are left out: no tenant-scoped search or payment data (BLOCKED). */

const CHAT_CHIPS = ['Чи вкладаємось у бюджет?', 'Що треба уточнити?', 'Оптимізувати витрати', 'Перевірити ризики', 'Що робити далі?', 'Покажи, як скласти кошторис']

function Chat({ language, S, R, chat, chatText, setChatText, sendChat, go, startTour }: { language: 'ua' | 'cz'; S: ObjectState; R: Readiness; chat: ChatMsg[]; chatText: string; setChatText: (value: string) => void; sendChat: (q?: string) => void; go: (id: string) => void; startTour: (id: string) => void }) {
  const t = useT(language)
  const end = useRef<HTMLSpanElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [chat.length])
  const ns = assistantNotes(S, R, language), cz = language === 'cz'
  /* Greeting written in the panel's language; the note inside it is already in that language (names as typed). */
  const hello = cz
    ? 'Dobrý den, tady Metrinka. ' + (ns.length ? 'Vidím poznámek: ' + ns.length + '. Nejdůležitější: ' + escText(ns[0].t) + '.' : 'Žádné poznámky.') + ' Odpovím na otázky k aplikaci, najdu něco ve vaší zakázce nebo vás provedu krok za krokem.'
    : 'Вітаю, я Рулетка. ' + (ns.length ? 'Бачу зауважень: ' + ns.length + '. Найважливіше: ' + escText(ns[0].t) + '.' : 'Зауважень немає.') + ' Можу відповісти на питання про додаток, знайти щось у вашому об\'єкті або провести крок за кроком.'
  const msgs: ChatMsg[] = chat.length ? chat : [{ who: 'ai', html: hello, go: ns.length ? ns[0].go : null }]
  return <><h4>{t("Чат з помічником")}</h4><div className="chatlog" aria-live="polite">{msgs.map((m, i) => m.who === 'me' ? <div key={i} className="cm me">{m.text}</div> : <div key={i} className="cm ai"><span dangerouslySetInnerHTML={{ __html: translateAssistantHtml(m.html, t, objectUserTerms(S)) }} />
      {m.go && <div><button className="btn link" type="button" onClick={() => go(m.go!)}>{t("Показати на екрані")}</button></div>}
      {m.tour && <div><button className="btn link" type="button" onClick={() => startTour(m.tour!)}>{t("Провести мене крок за кроком")}</button></div>}
      {m.tours && <div className="chips">{m.tours.map(tour => <button key={tour.id} className="chip" type="button" onClick={() => startTour(tour.id)}>{t(tour.t)}</button>)}</div>}
      {m.chips && m.chips.length > 0 && <div className="chips">{m.chips.map(c => <button key={c} className="chip" type="button" onClick={() => sendChat(c)}>{t(c)}</button>)}</div>}
      {m.support && <div><button className="btn link" type="button" disabled title={t(BLOCKED.support)}>{t("Передати питання підтримці")}</button> <span className="msg">({t(BLOCKED.support)})</span></div>}
    </div>)}<span ref={end}></span></div>
    <div className="chips">{CHAT_CHIPS.map(q => <button key={q} className="chip" type="button" onClick={() => sendChat(q)}>{t(q)}</button>)}</div>
    <div className="chatin"><input id="chat-in" value={chatText} placeholder={t("Запитайте про додаток або свій об'єкт")} autoComplete="off" aria-label={t("Питання помічникові")} onChange={event => setChatText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); sendChat() } }} /><button className="btn primary sm" type="button" onClick={() => sendChat()}>{t("Надіслати")}</button></div>
    <div className="msg">{t("Відповіді базуються на довідці додатка й цифрах вашого об'єкта. Ідеї для перевірки, не вказівки; рішення за вами.")}</div></>
}

function escText(s: string) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]) }
