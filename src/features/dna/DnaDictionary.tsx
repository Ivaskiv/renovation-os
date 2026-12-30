import { useEffect, useState } from 'react'
import { aiCandidates, filterDnaTerms, type DnaFilter, type DnaTerm } from '../../domain/i18n/dna'
import { addDnaTerm, dnaChanged, readDnaTerms, removeDnaTerm, scanDnaTerms, translateDnaTerms, updateDnaTerm, type DnaClient } from './service'
import './dna.css'

const copy = {
  ua: { title: 'Мої роботи й ціни', scan: "Знайти терміни в об'єктах", ai: 'Перекласти неперекладені (AI)', missingProvider: 'AI-переклад не налаштовано', all: 'Усі', missing: 'Без перекладу', unverified: 'Не перевірені', search: 'Пошук термінів', ua: 'Ваш термін', cs: 'Чеською (для документів)', source: 'Джерело', verified: 'Перевірено', owner: 'Ви', remove: 'Видалити', empty: "Словник поки порожній. Він наповнюється двома способами: кнопка «Знайти терміни в об'єктах» бере назви робіт із ваших кошторисів, а «+ Термін» додає слово вручну. Усе зберігається одразу в базі вашої компанії, окремої кнопки «Зберегти» немає.", add: '+ Термін', term: 'Термін (як пишете ви)', translation: 'Переклад чеською (необов’язково)', addSave: 'Додати', cancel: 'Скасувати', duplicate: 'Такий термін уже є в словнику.', added: 'Термін додано.', hint: 'Словник — ваші слова й переклади для документів чеською. Зберігається автоматично.', noResults: 'Немає термінів за цим фільтром.', loading: 'Завантаження…', error: 'Не вдалося завершити дію. Оновіть словник і повторіть.', refresh: 'Оновити', confirm: 'Видалити термін зі словника?', skipped: 'Пропущено термінів довших за 200 символів: ' },
  cz: { title: 'Moje práce a ceny', scan: 'Najít termíny v zakázkách', ai: 'Přeložit nepřeložené (AI)', missingProvider: 'Překlad AI není nastaven', all: 'Vše', missing: 'Bez překladu', unverified: 'Neověřené', search: 'Hledat termíny', ua: 'Váš termín', cs: 'Česky (pro dokumenty)', source: 'Zdroj', verified: 'Ověřeno', owner: 'Vy', remove: 'Smazat', empty: 'Slovník je zatím prázdný. Plní se dvěma způsoby: tlačítko «Najít termíny v zakázkách» převezme názvy prací z vašich rozpočtů a «+ Termín» přidá slovo ručně. Vše se ukládá hned do databáze vaší firmy, tlačítko «Uložit» není potřeba.', add: '+ Termín', term: 'Termín (vlastními slovy)', translation: 'Překlad (nepovinné)', addSave: 'Přidat', cancel: 'Zrušit', duplicate: 'Tento termín už ve slovníku je.', added: 'Termín přidán.', hint: 'Slovník — vaše slova a překlady pro dokumenty v češtině. Ukládá se automaticky.', noResults: 'Tomuto filtru neodpovídají žádné termíny.', loading: 'Načítání…', error: 'Akci se nepodařilo dokončit. Obnovte slovník a zkuste to znovu.', refresh: 'Obnovit', confirm: 'Smazat termín ze slovníku?', skipped: 'Vynechané termíny delší než 200 znaků: ' },
}

export function DnaDictionary({ client, tenantId, language }: { client: DnaClient; tenantId: string; language: 'ua' | 'cz' }) {
  const t = copy[language]
  const [rows, setRows] = useState<DnaTerm[]>([])
  const [filter, setFilter] = useState<DnaFilter>('all')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [revision, setRevision] = useState(0)
  const [adding, setAdding] = useState(false), [term, setTerm] = useState(''), [translation, setTranslation] = useState('')
  useEffect(() => {
    let live = true
    void readDnaTerms(client, tenantId).then(value => {
      if (live) { setRows(value); setDrafts({}); setBusy(false); setError(false) }
    }).catch(() => { if (live) { setError(true); setBusy(false) } })
    return () => { live = false }
  }, [client, tenantId, revision])
  const visible = filterDnaTerms(rows, filter, search), candidates = aiCandidates(rows)
  async function action(run: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError(false); setMessage('')
    try { await run() }
    catch (e) { setMessage(e instanceof Error && e.message === 'provider_not_configured' ? t.missingProvider : e instanceof Error && e.message === 'duplicate_term' ? t.duplicate : t.error) }
    finally {
      try { setRows(await readDnaTerms(client, tenantId)); setDrafts({}) }
      catch { setError(true) }
      window.dispatchEvent(new Event(dnaChanged))
      setBusy(false)
    }
  }
  async function save(row: DnaTerm, cs: string) {
    if (cs.trim() === row.cs) return
    await action(async () => { await updateDnaTerm(client, tenantId, row, { cs: cs.trim(), source: 'owner', verified: true }) })
  }
  function submitTerm() {
    if (!term.trim()) return
    void action(async () => { await addDnaTerm(client, tenantId, term, translation, language); setTerm(''); setTranslation(''); setAdding(false); setMessage(t.added) })
  }
  return <section className="dna-page" id="dna" aria-busy={busy}>
    <header className="dna-heading"><div><h1>{t.title}</h1><p className="dna-hint">{t.hint}</p></div><div className="dna-actions">
      <button className="new-project-button" type="button" disabled={busy || error} aria-expanded={adding} onClick={() => setAdding(v => !v)}>{t.add}</button>
      <button className="details-button" disabled={busy || error} onClick={() => void action(async () => { const skipped = await scanDnaTerms(client, tenantId); if (skipped) setMessage(t.skipped + skipped) })}>{t.scan}</button>
      <button className="details-button" disabled={busy || error || !candidates.length} onClick={() => void action(() => translateDnaTerms(client, tenantId, candidates))}>{t.ai} ({candidates.length})</button>
    </div></header>
    {adding && <form className={'dna-add' + (language === 'cz' ? ' one' : '')} onSubmit={event => { event.preventDefault(); submitTerm() }}>
      <label><span>{t.term}</span><input autoFocus maxLength={200} value={term} onChange={event => setTerm(event.target.value)} placeholder={language === 'ua' ? 'напр. Шпаклювання стін' : 'např. Stěrkování stěn'} /></label>
      {language === 'ua' && <label><span>{t.translation}</span><input maxLength={200} value={translation} onChange={event => setTranslation(event.target.value)} placeholder="např. Stěrkování stěn" /></label>}
      <div className="dna-add-actions"><button className="new-project-button" type="submit" disabled={busy || !term.trim()}>{t.addSave}</button><button className="details-button" type="button" onClick={() => setAdding(false)}>{t.cancel}</button></div>
    </form>}
    <div className="dna-controls"><div role="group" aria-label={t.title}>{(['all', 'missing', 'unverified'] as const).map(f => <button className={'dna-filter' + (filter === f ? ' selected' : '')} key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{t[f]}</button>)}</div>
      <input type="search" aria-label={t.search} placeholder={t.search} value={search} onChange={event => setSearch(event.target.value)} />
    </div>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{t.error} <button type="button" className="details-button" disabled={busy} onClick={() => { setBusy(true); setRevision(value => value + 1) }}>{t.refresh}</button></p>}
    {busy && <p role="status">{t.loading}</p>}
    {!busy && !error && !visible.length && <div className="dna-empty">{rows.length ? t.noResults : t.empty}</div>}
    {visible.length > 0 && <div className="dna-table-wrap"><table className="dna-table"><thead><tr><th>{t.ua}</th><th>{t.cs}</th><th>{t.source}</th><th>{t.verified}</th><th>{t.remove}</th></tr></thead><tbody>
      {visible.map(row => <tr key={row.id}><td>{row.ua}</td><td><input aria-label={t.cs + ': ' + row.ua} maxLength={200} disabled={busy || error} value={drafts[row.id] ?? row.cs}
        onChange={event => setDrafts(current => ({ ...current, [row.id]: event.target.value }))}
        onBlur={event => void save(row, event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /></td>
        <td>{row.source === 'owner' ? t.owner : 'AI'}</td>
        <td><input type="checkbox" aria-label={t.verified + ': ' + row.ua} checked={row.verified} disabled={busy || error || !row.cs.trim()} onChange={event => { const verified = event.target.checked; void action(async () => { await updateDnaTerm(client, tenantId, row, { cs: row.cs, source: row.source, verified }) }) }} /></td>
        <td><button className="dna-remove" disabled={busy || error} aria-label={t.remove + ': ' + row.ua} onClick={() => { if (window.confirm(t.confirm)) void action(() => removeDnaTerm(client, tenantId, row)) }}>×</button></td></tr>)}
    </tbody></table></div>}
  </section>
}
