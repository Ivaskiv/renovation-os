/* Sidebar «Приймання та акти»: objects with an approved estimate, the state of their handover, and the protocol editor.
   Rules: src/domain/handover.ts. Table: project_handovers (owner-only, signed protocols frozen). */
import { useEffect, useMemo, useState } from 'react'
import { finalInvoiceReady, handoverState, nextNumber, type Handover, type HandoverState } from '../../domain/handover'
import { isDemoName } from '../../domain/demoWorkspace'
import { createHandover, handoverError, loadHandovers, type Client, type HandoverData } from './handoverApi'
import { HandoverEditor } from './HandoverEditor'
import '../invoices/invoices.css'
import './handover.css'

type Props = { client: Client; tenantId: string; language: 'ua' | 'cz'; onOpenProject: (id: string) => void }
const ORDER: Record<HandoverState, number> = { defects: 0, draft: 1, none: 2, accepted: 3 }

export function HandoverWorkspace({ client, tenantId, language, onOpenProject }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }))
  const [data, setData] = useState<HandoverData | null>(null), [failed, setFailed] = useState(false), [revision, setRevision] = useState(0)
  const [projectId, setProjectId] = useState(''), [handoverId, setHandoverId] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')

  useEffect(() => {
    let live = true
    loadHandovers(client, tenantId).then(v => { if (live) { setData(v); setFailed(false) } }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [client, tenantId, revision])

  const byProject = useMemo(() => {
    const m = new Map<string, Handover[]>()
    for (const h of data?.handovers ?? []) m.set(h.project_id, [...(m.get(h.project_id) ?? []), h].sort((a, b) => a.number - b.number))
    return m
  }, [data])
  const projects = useMemo(() => [...(data?.projects ?? [])].sort((a, b) => {
    const sa = handoverState(byProject.get(a.id) ?? []), sb = handoverState(byProject.get(b.id) ?? [])
    return ORDER[sa] - ORDER[sb] || (a.workStatus === 'finished' ? -1 : 0) - (b.workStatus === 'finished' ? -1 : 0) || a.name.localeCompare(b.name)
  }), [data, byProject])
  const project = projects.find(p => p.id === projectId) ?? null
  const list = project ? byProject.get(project.id) ?? [] : []
  const current = list.find(h => h.id === handoverId) ?? list[list.length - 1] ?? null

  const STATE: Record<HandoverState, [string, string, string]> = {
    none: ['протоколу ще немає', 'bez protokolu', ''], draft: ['чернетка протоколу', 'koncept protokolu', 'open'],
    defects: ['прийнято з недоробками', 'převzato s vadami', 'overdue'], accepted: ['прийнято', 'převzato', 'paid'],
  }

  async function create(kind: Handover['kind']) {
    if (!project) return
    setBusy(true); setError('')
    try {
      const h = await createHandover(client, tenantId, project.id, nextNumber(list), kind, kind === 'final' ? project.works : [])
      setData(d => d && { ...d, handovers: [...d.handovers, h] }); setHandoverId(h.id)
    } catch (e) { setError(handoverError(e, ua)) } finally { setBusy(false) }
  }
  function saved(h: Handover | null) {
    setData(d => d && { ...d, handovers: h ? d.handovers.map(x => x.id === h.id ? h : x) : d.handovers.filter(x => x.id !== current?.id) })
    if (!h) setHandoverId('')
  }

  return <div className="content inv-page ho-page">
    <header className="home-head"><div><p className="home-eyebrow">{L('Předávací protokol · недоробки · підпис замовника', 'Předávací protokol · vady · podpis objednatele')}</p><h1>{L('Приймання та акти', 'Předání a protokoly')}</h1></div></header>
    {failed && <p className="bill-empty" role="alert">{L('Не вдалося завантажити протоколи.', 'Protokoly se nepodařilo načíst.')} <button type="button" className="home-link" onClick={() => setRevision(v => v + 1)}>{L('Спробувати ще', 'Zkusit znovu')}</button></p>}
    {!data && !failed && <p className="bill-empty" role="status">{L('Завантажуємо…', 'Načítáme…')}</p>}
    {data && projects.length === 0 && <p className="bill-empty">{L('Протокол створюється для об’єкта з погодженим кошторисом. Погодьте кошторис на екрані об’єкта — і він з’явиться тут.', 'Protokol se vytváří pro stavbu se schváleným rozpočtem. Schvalte rozpočet na obrazovce stavby — pak se objeví zde.')}</p>}

    {data && projects.length > 0 && <section className="home-panel inv-panel">
      <h2 className="ho-title">{L('Об’єкти', 'Stavby')}</h2>
      <ul className="inv-list">{projects.map(p => {
        const hs = byProject.get(p.id) ?? [], s = handoverState(hs), inv = finalInvoiceReady(hs)
        return <li key={p.id} className={'ho-row' + (p.id === projectId ? ' active' : '')}>
          <div className="inv-what"><strong>{p.name}{isDemoName(p.name) && <em className="inv-demo">ДЕМО</em>}</strong>
            <small>{p.customer || L('клієнт не вказаний', 'zákazník neuveden')} · {p.workStatus === 'finished' ? L('роботи завершено', 'práce dokončeny') : p.workStatus === 'in_progress' ? L('у роботі', 'probíhá') : L('ще не почато', 'nezahájeno')}</small></div>
          <span className={'inv-badge ' + STATE[s][2]}>{STATE[s][ua ? 0 : 1]}{inv.openDefects ? ` · ${inv.openDefects}` : ''}</span>
          <div className="inv-acts">
            <button type="button" className="home-link" onClick={() => onOpenProject(p.id)}>{L('Об’єкт', 'Stavba')}</button>
            <button type="button" className={'home-btn' + (p.id === projectId ? ' primary' : '')} onClick={() => { setProjectId(p.id === projectId ? '' : p.id); setHandoverId(''); setError('') }}>{p.id === projectId ? L('Згорнути', 'Sbalit') : hs.length ? L('Протоколи', 'Protokoly') : L('Створити протокол', 'Vytvořit protokol')}</button>
          </div>
        </li>
      })}</ul>
    </section>}

    {project && <section className="home-panel inv-panel ho-protocols">
      <div className="home-panel-head"><h2>{project.name}</h2>
        <div className="home-head-actions">
          <button type="button" className="home-btn" disabled={busy} onClick={() => void create('partial')}>{L('+ Частковий', '+ Dílčí')}</button>
          <button type="button" className="home-btn primary" disabled={busy} onClick={() => void create('final')}>{L('+ Протокол здачі', '+ Předávací protokol')}</button>
        </div></div>
      {error && <p className="bill-msg err">{error}</p>}
      {list.length === 0 ? <p className="bill-empty">{L('Протоколу ще немає. «Протокол здачі» — коли здаєте весь об’єкт: усі роботи з кошторису вже будуть у ньому. «Частковий» — коли здаєте етап.', 'Zatím žádný protokol. «Předávací protokol» — při předání celého díla, práce z rozpočtu budou předvyplněny. «Dílčí» — při předání etapy.')}</p>
        : list.length > 1 && <div className="home-filter" role="group" aria-label={L('Протоколи', 'Protokoly')}>{list.map(h => <button key={h.id} type="button" aria-pressed={current?.id === h.id} onClick={() => setHandoverId(h.id)}>№ {h.number} {h.kind === 'partial' ? L('частковий', 'dílčí') : ''}{h.status === 'signed' ? ' ✓' : ''}</button>)}</div>}
      {current && <HandoverEditor key={current.id} client={client} tenantId={tenantId} language={language} today={today} project={project} handover={current} data={data!} onSaved={saved} />}
    </section>}
  </div>
}
