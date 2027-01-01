/* LANG-01 + PDF-01 + MSG-01 on the object screen: which language the customer sees, the estimate PDF in that language,
   and the latest messages with the customer. The owner keeps working in his own language; writing to the customer goes
   through the bot («Замовнику: …»), where the translation is checked before anything is sent. */
import { useCallback, useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Group } from '../../domain/objectScreen'
import { estimatePdfHtml, type PdfAddendum, type PdfCompany } from '../../domain/estimatePdf'
import { printHandover } from '../handover/handoverPdf'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
type Msg = { id: string; direction: 'out' | 'in'; body_src: string; body_out: string | null; sent_at: string | null; status: string }
type Props = { client: Client; tenantId: string; projectId: string; projectName: string; version: number | null; groups: Group[]; language: 'ua' | 'cz'; ownerTerms: Record<string, string>; showToast: (m: string) => void }

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }) : ''

export function ClientCorner({ client, tenantId, projectId, projectName, version, groups, language, ownerTerms, showToast }: Props) {
  const ua = language === 'ua', L = (u: string, c: string) => (ua ? u : c)
  const [lang, setLang] = useState<'ua' | 'cz' | null>(null), [info, setInfo] = useState<{ customer: string | null; address: string | null }>({ customer: null, address: null })
  const [company, setCompany] = useState<PdfCompany>(null), [addenda, setAddenda] = useState<PdfAddendum[]>([]), [msgs, setMsgs] = useState<Msg[]>([])
  const db = (t: string) => client.from(t) as unknown as { select: (c: string) => { eq: (k: string, v: string) => PromiseLike<{ data: Row[] | null; error: unknown }> } }
  const rpc = client.rpc.bind(client) as unknown as (f: string, a: Row) => PromiseLike<{ data: unknown; error: unknown }>

  const load = useCallback(async () => {
    const [p, c, a, m] = await Promise.all([db('projects').select('client_lang,customer_name,project_address').eq('id', projectId),
      db('tenant_company_profiles').select('legal_name,ico,phone,email').eq('tenant_id', tenantId),
      db('estimate_addenda').select('number,title,customer_cents,status').eq('project_id', projectId),
      db('project_messages').select('id,direction,body_src,body_out,sent_at,status').eq('project_id', projectId)])
    const pr = (p.data ?? [])[0]
    if (pr) { setLang(pr.client_lang === 'ua' ? 'ua' : 'cz'); setInfo({ customer: (pr.customer_name as string) || null, address: (pr.project_address as string) || null }) }
    const co = (c.data ?? [])[0]
    setCompany(co ? { legal_name: (co.legal_name as string) || null, ico: (co.ico as string) || null, phone: (co.phone as string) || null, email: (co.email as string) || null } : null)
    setAddenda(((a.data ?? []) as Row[]).filter(x => x.status === 'approved').sort((x, y) => Number(x.number) - Number(y.number))
      .map(x => ({ code: 'D' + x.number, title: String(x.title ?? ''), cents: Number(x.customer_cents ?? 0) })))
    setMsgs(((m.data ?? []) as unknown as Msg[]).filter(x => x.status === 'sent').sort((x, y) => String(y.sent_at).localeCompare(String(x.sent_at))).slice(0, 5))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, tenantId])
  useEffect(() => { void load() }, [load])

  async function pick(next: 'ua' | 'cz') {
    if (next === lang) return
    const r = await rpc('set_project_client_lang', { p_project: projectId, p_lang: next })
    if (r.error || (r.data as Row | null)?.status !== 'ok') return showToast(L('Не вдалося змінити мову', 'Jazyk se nepodařilo změnit'))
    setLang(next); showToast(next === 'cz' ? L('Замовник бачить усе чеською', 'Zákazník vidí vše česky') : L('Замовник бачить усе українською', 'Zákazník vidí vše ukrajinsky'))
  }
  function pdf(as: 'ua' | 'cz') {
    const html = estimatePdfHtml({ lang: as, project: projectName, customer: info.customer, address: info.address, version, date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }),
      company, groups, addenda, ownerTerms })
    try { printHandover(html) } catch { showToast(L('Друк недоступний у цьому браузері', 'Tisk v tomto prohlížeči není dostupný')) }
  }

  return <section className="card" data-component="ClientCorner"><div className="card-h"><h2>{L('Замовник', 'Zákazník')}</h2><span className="meta">{L('ви пишете українською — замовник бачить своєю мовою', 'píšete ukrajinsky — zákazník vidí ve svém jazyce')}</span></div>
    <div className="btns" role="group" aria-label={L('Мова замовника', 'Jazyk zákazníka')}>
      <span className="meta">{L('Мова замовника:', 'Jazyk zákazníka:')}</span>
      {(['cz', 'ua'] as const).map(l => <button key={l} type="button" className={'btn sm' + (lang === l ? ' primary' : '')} aria-pressed={lang === l} onClick={() => void pick(l)}>{l === 'cz' ? 'Čeština' : 'Українська'}</button>)}
    </div>
    <div className="btns" style={{ marginTop: 10 }}>
      <button type="button" className="btn sm" onClick={() => pdf(lang ?? 'cz')}>{L('📄 PDF кошторису для замовника', '📄 PDF rozpočtu pro zákazníka')}{lang ? ' · ' + lang.toUpperCase() : ''}</button>
      {lang !== 'ua' && <button type="button" className="btn sm" onClick={() => pdf('ua')}>{L('📄 PDF українською (для себе)', '📄 PDF ukrajinsky (pro sebe)')}</button>}
    </div>
    <div className="msg">{L('Написати замовнику: у боті — «Замовнику: …» текстом або голосом. Бот перекладе, перевірить числа й терміни і надішле лише після «Надіслати». Фактура й протокол — завжди чеською.',
      'Napsat zákazníkovi: v botu „Zákazníkovi: …“ textem nebo hlasem. Bot přeloží, zkontroluje čísla a pojmy a odešle až po „Odeslat“. Faktura a protokol jsou vždy česky.')}</div>
    {msgs.length > 0 && <ul className="cc-list" aria-label={L('Останні повідомлення', 'Poslední zprávy')}>{msgs.map(m => <li key={m.id}><b>{m.direction === 'out' ? L('Ви → замовник', 'Vy → zákazník') : L('Замовник', 'Zákazník')}</b> · <span className="meta">{when(m.sent_at)}</span><br />
      {m.body_src}{m.direction === 'out' && m.body_out && m.body_out !== m.body_src ? <><br /><span className="meta">{m.body_out}</span></> : null}</li>)}</ul>}
  </section>
}
