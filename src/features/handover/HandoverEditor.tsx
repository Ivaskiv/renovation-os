/* One předávací protokol: date, kind, handed-over works, defects, note, PDF and "signed by the customer".
   A signed protocol is read-only except marking defects fixed (the database enforces the same). */
import { useEffect, useState } from 'react'
import { lateDefects, newDefect, openDefects, type Handover } from '../../domain/handover'
import { isDemoName } from '../../domain/demoWorkspace'
import { czDate } from '../objectScreen/invoicePdf'
import { deleteHandover, handoverError, saveHandover, type Client, type HandoverData, type HandoverProject } from './handoverApi'
import { handoverHtml, printHandover } from './handoverPdf'
import { PhotoStrip } from '../files/PhotoStrip'
import { listFiles } from '../files/filesApi'
import { filesFor, type ProjectFile } from '../../domain/projectFiles'

type Props = { client: Client; tenantId: string; language: 'ua' | 'cz'; today: string; project: HandoverProject; handover: Handover; data: HandoverData; onSaved: (h: Handover | null) => void }

export function HandoverEditor({ client, tenantId, language, today, project, handover: h, data, onSaved }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const signed = h.status === 'signed'
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null)
  const [defect, setDefect] = useState(''), [due, setDue] = useState(''), [note, setNote] = useState(h.note)
  const [signer, setSigner] = useState(project.customer.replace(/^ДЕМО · /, '')), [signDate, setSignDate] = useState(today), [confirmDelete, setConfirmDelete] = useState(false)
  const [files, setFiles] = useState<ProjectFile[]>([])
  useEffect(() => {
    let live = true
    listFiles(client, tenantId, project.id).then(v => { if (live) setFiles(v) }).catch(() => {})
    return () => { live = false }
  }, [client, tenantId, project.id])
  const strip = (defectId: string | null, small = false) => <PhotoStrip client={client} tenantId={tenantId} projectId={project.id} language={language} small={small}
    files={filesFor(files, h.id, defectId)} handoverId={h.id} defectId={defectId} onAdded={f => setFiles(v => [...v, f])} onRemoved={id => setFiles(v => v.filter(x => x.id !== id))} />
  const chosen = new Set(h.works.map(w => w.name + '|' + w.unit))
  /* Works to choose from: the estimate plus works already in the protocol that the estimate no longer has. */
  const inEstimate = new Set(project.works.map(w => w.name + '|' + w.unit))
  const works = [...project.works, ...h.works.filter(w => !inEstimate.has(w.name + '|' + w.unit))]

  async function run(patch: Parameters<typeof saveHandover>[2], done?: string) {
    setBusy(true); setMsg(null)
    try { onSaved(await saveHandover(client, h, patch)); if (done) setMsg({ text: done }) }
    catch (e) { setMsg({ text: handoverError(e, ua), err: true }) }
    finally { setBusy(false) }
  }
  function toggleWork(key: string) {
    const next = chosen.has(key) ? h.works.filter(w => w.name + '|' + w.unit !== key) : [...h.works, ...works.filter(w => w.name + '|' + w.unit === key)]
    void run({ works: next })
  }
  function addDefect() {
    if (!defect.trim()) return
    void run({ defects: [...h.defects, newDefect(defect, due)] }).then(() => { setDefect(''); setDue('') })
  }
  function pdf() {
    try { printHandover(handoverHtml(h, project, data.company, data.terms, isDemoName(project.name))) }
    catch { setMsg({ text: L('Не вдалося відкрити друк. Дозвольте спливні вікна.', 'Tisk se nepodařilo otevřít. Povolte vyskakovací okna.'), err: true }) }
  }
  async function remove() {
    setBusy(true)
    try { await deleteHandover(client, h); onSaved(null) } catch (e) { setMsg({ text: handoverError(e, ua), err: true }) } finally { setBusy(false) }
  }
  const open = openDefects(h).length, late = lateDefects(h, today)

  return <section className="home-panel ho-editor" aria-label={L('Протокол', 'Protokol')}>
    <div className="home-panel-head ho-editor-head">
      <h2>{h.kind === 'final' ? L('Протокол здачі', 'Předávací protokol') : L('Частковий протокол', 'Dílčí protokol')} № {h.number}</h2>
      <span className={'inv-badge ' + (signed ? (open ? 'open' : 'paid') : '')}>{signed ? (open ? L(`підписано · недоробок ${open}`, `podepsáno · vad ${open}`) : L('прийнято без зауважень', 'převzato bez výhrad')) : L('чернетка', 'koncept')}</span>
    </div>

    <div className="ho-fields">
      <label><span>{L('Дата здачі', 'Datum předání')}</span><input type="date" disabled={signed || busy} value={h.handed_on} onChange={e => void run({ handed_on: e.target.value || today })} /></label>
      <label><span>{L('Що здаємо', 'Co předáváme')}</span><select disabled={signed || busy} value={h.kind} onChange={e => void run({ kind: e.target.value as Handover['kind'] })}>
        <option value="final">{L('Весь об’єкт (кінцевий)', 'Celé dílo (konečný)')}</option><option value="partial">{L('Частину робіт', 'Část prací')}</option></select></label>
    </div>

    <h3 className="ho-sub">{L('Роботи в протоколі', 'Práce v protokolu')} <small>{h.works.length} / {works.length}</small>
      {!signed && works.length > 0 && <button type="button" className="home-link" disabled={busy} onClick={() => void run({ works: h.works.length === works.length ? [] : works })}>{h.works.length === works.length ? L('зняти всі', 'odznačit vše') : L('вибрати всі', 'vybrat vše')}</button>}</h3>
    {works.length === 0 ? <p className="bill-empty">{L('У кошторисі немає робіт. Протокол піде з формулюванням «обсяг за договором».', 'Rozpočet nemá práce. Protokol uvede «rozsah dle smlouvy».')}</p>
        : <ul className="ho-works">{works.map(w => { const key = w.name + '|' + w.unit; return <li key={key}><label>
        <input type="checkbox" disabled={signed || busy} checked={chosen.has(key)} onChange={() => toggleWork(key)} />
        <span>{w.name}{w.group && <small>{w.group}</small>}</span><b>{[w.qty, w.unit].filter(Boolean).join(' ')}</b></label></li> })}</ul>}

    <h3 className="ho-sub">{L('Недоробки й зауваження', 'Vady a nedodělky')} <small>{open ? L(`відкрито ${open}`, `otevřeno ${open}`) : L('немає', 'žádné')}{late ? L(` · прострочено ${late}`, ` · po termínu ${late}`) : ''}</small></h3>
    {h.defects.length > 0 && <ul className="ho-defects">{h.defects.map(d => <li key={d.id} className={d.fixed_on ? 'fixed' : d.due_on && d.due_on < today ? 'late' : ''}>
      <span>{d.text}{d.by === 'customer' && <em className="inv-demo">{L('від замовника', 'od zákazníka')}</em>}<small>{d.due_on ? L('виправити до ', 'odstranit do ') + czDate(d.due_on) : L('без терміну', 'bez termínu')}{d.fixed_on ? L(' · виправлено ', ' · odstraněno ') + czDate(d.fixed_on) : ''}</small></span>
      {d.fixed_on ? <button type="button" className="home-link" disabled={busy} onClick={() => void run({ defects: h.defects.map(x => x.id === d.id ? { ...x, fixed_on: null } : x) })}>{L('не виправлено', 'neodstraněno')}</button>
        : <button type="button" className="home-btn" disabled={busy} onClick={() => void run({ defects: h.defects.map(x => x.id === d.id ? { ...x, fixed_on: today } : x) })}>{L('Виправлено', 'Odstraněno')}</button>}
      {!signed && <button type="button" className="dna-remove" aria-label={L('Прибрати', 'Odebrat')} disabled={busy} onClick={() => void run({ defects: h.defects.filter(x => x.id !== d.id) })}>×</button>}
      <div className="ho-defect-photos">{strip(d.id, true)}</div>
    </li>)}</ul>}
    {!signed && <form className="ho-add" onSubmit={e => { e.preventDefault(); addDefect() }}>
      <input maxLength={300} placeholder={L('напр. Підрізати силікон біля ванни', 'např. Dořezat silikon u vany')} aria-label={L('Недоробка', 'Vada')} value={defect} onChange={e => setDefect(e.target.value)} />
      <input type="date" aria-label={L('Виправити до', 'Odstranit do')} min={today} value={due} onChange={e => setDue(e.target.value)} />
      <button type="submit" className="home-btn" disabled={busy || !defect.trim()}>{L('+ Додати', '+ Přidat')}</button>
    </form>}

    <h3 className="ho-sub">{L('Фото об’єкта при здачі', 'Fotodokumentace předání')} <small>{filesFor(files, h.id).length}</small></h3>
    {strip(null)}

    <label className="ho-note"><span>{L('Примітка в протоколі', 'Poznámka v protokolu')}</span>
      <textarea rows={2} maxLength={2000} disabled={signed || busy} value={note} onChange={e => setNote(e.target.value)} onBlur={() => { if (note !== h.note) void run({ note }) }} /></label>

    {msg && <p className={'bill-msg' + (msg.err ? ' err' : '')} role="status">{msg.text}</p>}

    <div className="ho-actions">
      <button type="button" className="home-btn" onClick={pdf}>{L('PDF протокол (чеською)', 'PDF protokol')}</button>
      {!signed && (h.sent_at ? <span className="ho-sent">{L('Надіслано замовнику в портал — чекаємо підтвердження', 'Odesláno do portálu — čekáme na potvrzení')} <button type="button" className="home-link" disabled={busy} onClick={() => void run({ sent_at: null })}>{L('сховати', 'skrýt')}</button></span>
        : <button type="button" className="home-btn" disabled={busy} onClick={() => void run({ sent_at: new Date().toISOString() }, L('Протокол видно замовнику в порталі. Посилання на портал — на екрані об’єкта.', 'Protokol je vidět v portálu zákazníka. Odkaz na portál je na obrazovce stavby.'))}>{L('Надіслати замовнику в портал', 'Poslat zákazníkovi do portálu')}</button>)}
      {!signed && <div className="ho-sign">
        <input aria-label={L('Хто прийняв', 'Kdo převzal')} placeholder={L('Ім’я замовника', 'Jméno objednatele')} maxLength={160} value={signer} onChange={e => setSigner(e.target.value)} />
        <input type="date" aria-label={L('Дата підпису', 'Datum podpisu')} max={today} value={signDate} onChange={e => setSignDate(e.target.value)} />
        <button type="button" className="home-btn primary" disabled={busy || !signer.trim()} onClick={() => void run({ status: 'signed', signed_by: signer.trim(), signed_on: signDate || today, signed_via: 'paper' }, L('Протокол підписано. Тепер можна виставити кінцеву фактуру.', 'Protokol podepsán. Lze vystavit konečnou fakturu.'))}>{L('Підписано замовником', 'Podepsáno objednatelem')}</button>
      </div>}
      {signed && <p className="ho-signed">{L('Прийняв(ла): ', 'Převzal(a): ')}<b>{h.signed_by}</b>, {czDate(h.signed_on)} · {h.signed_via === 'portal' ? L('у порталі', 'v portálu') : L('на папері', 'na papíře')}</p>}
      {!signed && (!confirmDelete ? <button type="button" className="home-link" disabled={busy} onClick={() => setConfirmDelete(true)}>{L('Видалити чернетку', 'Smazat koncept')}</button>
        : <button type="button" className="home-btn danger" disabled={busy} onClick={() => void remove()}>{L('Так, видалити', 'Ano, smazat')}</button>)}
    </div>
  </section>
}
