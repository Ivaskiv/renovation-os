/* ASSISTANT-01: ask Рулетка about your business. Facts come from src/domain/assistantFacts.ts (the same rules as
   «Звітність»); the answer comes from the `assistant` edge function. History lives only in this panel. */
import { useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { buildReport } from '../../domain/reports'
import { assistantRequest, buildFacts, QUICK_QUESTIONS, type AssistantLang, type AssistantTurn } from '../../domain/assistantFacts'
import { confirmed, loadReportData } from '../reports/ReportsWorkspace'
import { getDemoMode } from '../../app/demoMode'
import { loadCrewFacts } from './crewData'
import { CommandCard } from './CommandCard'
import { isCommand, readCommand, type Command } from '../../domain/ruletkaCommand'
import './assistant.css'

type Client = ReturnType<typeof createClient>
type Props = { client: Client; tenantId: string; company: string; language: AssistantLang; screen: string; onOpenProject?: (id: string) => void; onChanged?: () => void }
const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env

const ERRORS: Record<string, [string, string]> = {
  rate_limited: ['Забагато питань підряд — зачекайте хвилинку 🙂', 'Příliš mnoho otázek najednou — chvilku počkejte 🙂'],
  provider_not_configured: ['Розумна частина ще не налаштована на сервері.', 'Chytrá část ještě není na serveru nastavená.'],
  unauthorized: ['Сесія закінчилась — оновіть сторінку й увійдіть знову.', 'Relace vypršela — obnovte stránku a přihlaste se.'],
  default: ['Не вдалося отримати відповідь. Спробуйте ще раз.', 'Odpověď se nepodařilo získat. Zkuste to znovu.'],
}

export function AssistantChat({ client, tenantId, company, language, screen, onOpenProject, onChanged }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [turns, setTurns] = useState<AssistantTurn[]>([]), [draft, setDraft] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const facts = useRef<{ at: number; value: unknown } | null>(null)
  const [card, setCard] = useState<{ q: string; cmd: Command } | null>(null), [opened, setOpened] = useState<string | null>(null)

  async function currentFacts() {
    if (facts.current && Date.now() - facts.current.at < 5 * 60000) return facts.current.value
    const demo = getDemoMode(), today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' })
    const [data, crew] = await Promise.all([loadReportData(client, tenantId), loadCrewFacts(client, tenantId, today, demo).catch(() => null)])
    const monthKey = today.slice(0, 7), receipts = confirmed(data.receipts)
    const value = buildFacts({ company, today, screen, demo, monthKey,
      allTime: buildReport(data.projects, data.invoices, data.logs, data.kinds, 'all', receipts, demo),
      month: buildReport(data.projects, data.invoices, data.logs, data.kinds, { month: monthKey }, receipts, demo) })
    if (crew) Object.assign(value, { crew })
    facts.current = { at: Date.now(), value }
    return value
  }

  async function ask(question: string) {
    const q = question.trim()
    if (!q || busy) return
    setBusy(true); setError(''); setDraft('')
    try {
      const { data: s } = await client.auth.getSession()
      const token = s.session?.access_token
      if (!token) throw new Error('unauthorized')
      /* SAY-01: «Додай …» / «Přidej …» is an action, not a question — fields first, the owner confirms on a card. */
      const command = isCommand(q)
      const res = await fetch((env.VITE_SUPABASE_URL ?? '') + '/functions/v1/assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '', Authorization: `Bearer ${token}` },
        body: JSON.stringify(assistantRequest(q, command ? {} : await currentFacts(), language, command ? [] : turns, command ? 'command' : 'answer')),
      })
      const body = await res.json().catch(() => ({})) as { answer?: string; error?: string; command?: unknown }
      if (command && res.ok) {
        const cmd = readCommand(body.command)
        if (cmd) setCard({ q, cmd })
        else setTurns(t => [...t, { q, a: L('Не зрозуміла, що додати. Скажіть, наприклад: «Додай об’єкт Квартира Прага 9, клієнт Новák» або «Додай Петра, плиточник, 250 крон».', 'Nerozuměla jsem, co přidat. Řekněte např.: „Přidej stavbu Byt Praha 9, zákazník Novák“ nebo „Přidej Petra, obkladač, 250 korun“.') }])
        return
      }
      if (!res.ok || !body.answer) throw new Error(body.error ?? 'default')
      setTurns(t => [...t, { q, a: body.answer as string }])
    } catch (e) {
      const key = e instanceof Error && ERRORS[e.message] ? e.message : 'default'
      setError(ERRORS[key][ua ? 0 : 1]); setDraft(q)
    } finally { setBusy(false) }
  }

  return <section className="as-chat" aria-label={L('Запитати Рулетку', 'Zeptat se Metrinky')}>
    {turns.length === 0 && <p className="as-hint">{L('Запитайте про гроші й об’єкти — я відповім за вашими цифрами.', 'Zeptejte se na peníze a stavby — odpovím podle vašich čísel.')}</p>}
    <div className="as-log" aria-live="polite">
      {turns.map((t, i) => <div key={i} className="as-turn"><p className="as-q">{t.q}</p><p className="as-a">{t.a}</p></div>)}
      {card && <div className="as-turn"><p className="as-q">{card.q}</p>
        <CommandCard client={client} tenantId={tenantId} ua={ua} command={card.cmd} onCancel={() => setCard(null)}
          onDone={(text, projectId) => { setTurns(t => [...t, { q: card.q, a: text }]); setCard(null); if (projectId) setOpened(projectId); onChanged?.() }} /></div>}
      {opened && onOpenProject && <button type="button" className="as-open" onClick={() => onOpenProject(opened)}>{L('Відкрити кошторис →', 'Otevřít rozpočet →')}</button>}
      {busy && <p className="as-a as-typing">{L('Рулетка рахує…', 'Metrinka počítá…')}</p>}
    </div>
    {error && <p className="as-error" role="alert">{error}</p>}
    {turns.length === 0 && !busy && <div className="as-chips">{QUICK_QUESTIONS[language].map(q => <button key={q} type="button" onClick={() => void ask(q)}>{q}</button>)}</div>}
    <form className="as-form" onSubmit={e => { e.preventDefault(); void ask(draft) }}>
      <textarea value={draft} maxLength={500} rows={2} placeholder={L('Питання або «Додай …»', 'Otázka nebo „Přidej …“')} aria-label={L('Ваше питання', 'Vaše otázka')}
        onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(draft) } }} />
      <button type="submit" disabled={busy || !draft.trim()}>{L('Запитати', 'Zeptat se')}</button>
    </form>
    <small className="as-note">{L('Відповідає штучний інтелект за даними «Звітності». Перевіряйте важливі рішення.', 'Odpovídá umělá inteligence podle údajů z «Reportů». Důležitá rozhodnutí si ověřte.')}</small>
  </section>
}
