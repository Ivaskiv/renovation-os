import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { PortalPage } from '../portal/PortalPage'
import { portalCall } from '../portal/portalApi'
import { previewTargets, type PreviewRole, type PreviewTarget } from '../../domain/rolePreview'
import { workerChat, type BotMsg, type WorkerDay } from '../../domain/botPreview'
import { BotChat } from './BotChat'
import './rolePreview.css'

type Client = ReturnType<typeof createClient>
type Row = Record<string, unknown>
const isDemo = (name: string) => /^ДЕМО\b|^DEMO\b/.test(name)

/* ROLES-01: «Подивитися очима…» — pick a worker or a customer and see exactly their page. Look-only. */
export function RolePreview({ client, tenantId, ua, demoMode, today, onClose, start }: {
  client: Client; tenantId: string; ua: boolean; demoMode: boolean; today: string; onClose: () => void; start?: PreviewRole
}) {
  const L = (u: string, c: string) => (ua ? u : c)
  const [role, setRole] = useState<PreviewRole>(start ?? 'worker')
  const [people, setPeople] = useState<PreviewTarget[] | null>(null)
  const [objects, setObjects] = useState<PreviewTarget[] | null>(null)
  const [target, setTarget] = useState('')
  const [session, setSession] = useState<string | null>(null)
  const [chat, setChat] = useState<BotMsg[] | null>(null)
  const [tab, setTab] = useState<'page' | 'bot'>('page')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    void Promise.all([
      client.from('crew_members').select('id,name,active,is_demo').eq('tenant_id', tenantId),
      client.from('projects').select('id,name,is_demo,archived_at').eq('tenant_id', tenantId),
    ]).then(([m, p]) => {
      if (!live) return
      setPeople(previewTargets(((m.data ?? []) as Row[]).filter(r => r.active !== false).map(r => ({ id: String(r.id), name: String(r.name), demo: r.is_demo === true || isDemo(String(r.name)) })), demoMode))
      setObjects(previewTargets(((p.data ?? []) as Row[]).filter(r => !r.archived_at).map(r => ({ id: String(r.id), name: String(r.name), demo: r.is_demo === true || isDemo(String(r.name)) })), demoMode))
    })
    return () => { live = false }
  }, [client, tenantId, demoMode])

  const list = role === 'worker' ? people : objects
  async function open() {
    const id = target || list?.[0]?.id
    if (!id) return
    setBusy(true); setError('')
    const rpc = client.rpc.bind(client) as unknown as (f: string, a: Row) => Promise<{ data: unknown; error: unknown }>
    const r = await rpc('owner_portal_preview', { p_kind: role, p_target: id })
    setBusy(false)
    if (r.error || typeof r.data !== 'string') { setError(L('Не вдалося відкрити перегляд. Спробуйте ще раз.', 'Náhled se nepodařilo otevřít. Zkuste to znovu.')); return }
    setSession(r.data)
    setTab('page')
    if (role === 'worker') {
      const v = await portalCall({ action: 'view', session: r.data }).catch(() => null) as { name?: string; company?: string; days?: WorkerDay[] } | null
      setChat(v ? workerChat(v.name ?? '', v.company ?? '', today, v.days ?? []) : null)
    } else setChat(null)
  }

  const name = list?.find(t => t.id === (target || list?.[0]?.id))?.name ?? ''
  if (session) return <div className="rp-full" role="dialog" aria-modal="true" aria-label={L('Перегляд очима', 'Náhled očima')}>
    <div className="rp-bar"><span>👁 {role === 'worker' ? L('Так бачить працівник', 'Takto to vidí pracovník') : L('Так бачить замовник', 'Takto to vidí zákazník')}: <b translate="no">{name}</b> · {L('лише перегляд, нічого не зберігається', 'jen náhled, nic se neukládá')}</span>
      {role === 'worker' && chat && <span className="rp-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'page'} onClick={() => setTab('page')}>{L('📅 Сторінка', '📅 Stránka')}</button>
        <button type="button" role="tab" aria-selected={tab === 'bot'} onClick={() => setTab('bot')}>{L('💬 Telegram-бот', '💬 Telegram bot')}</button></span>}
      <button type="button" onClick={() => { setSession(null); setChat(null) }}>{L('← Інша роль', '← Jiná role')}</button>
      <button type="button" onClick={onClose}>{L('Закрити', 'Zavřít')}</button></div>
    {tab === 'bot' && chat ? <BotChat messages={chat} ua={ua} /> :
    <div className="rp-page"><PortalPage token="preview" session={session} today={today} initialLang={ua ? 'ua' : 'cz'} /></div>}
  </div>

  return <div className="rp-full rp-pick" role="dialog" aria-modal="true" aria-labelledby="rp-title">
    <div className="rp-card">
      <h2 id="rp-title">👁 {L('Подивитися очима…', 'Podívat se očima…')}</h2>
      <p>{L('Перевірте застосунок у кожній ролі з цього ж акаунта. Перегляд — лише для читання: кнопки там нічого не змінюють.', 'Vyzkoušejte aplikaci v každé roli z tohoto účtu. Náhled je jen pro čtení: tlačítka v něm nic nemění.')}</p>
      <div className="rp-roles" role="radiogroup" aria-label={L('Роль', 'Role')}>
        {(['worker', 'customer'] as PreviewRole[]).map(r => <button key={r} type="button" role="radio" aria-checked={role === r} className={role === r ? 'on' : ''} onClick={() => { setRole(r); setTarget('') }}>
          {r === 'worker' ? L('👷 Працівник', '👷 Pracovník') : L('🏠 Замовник', '🏠 Zákazník')}</button>)}
      </div>
      {list === null ? <p role="status">{L('Завантаження…', 'Načítání…')}</p>
        : list.length === 0 ? <p className="rp-empty">{role === 'worker' ? L('У бригаді ще нікого немає. Додайте людину в «Бригада» або відкрийте ДЕМО.', 'V partě zatím nikdo není. Přidejte člověka v „Parta“ nebo otevřete DEMO.') : L('Об’єктів ще немає. Створіть об’єкт або відкрийте ДЕМО.', 'Zatím žádné stavby. Založte stavbu nebo otevřete DEMO.')}</p>
        : <label className="rp-select">{role === 'worker' ? L('Хто', 'Kdo') : L('Об’єкт замовника', 'Stavba zákazníka')}
          <select value={target || list[0].id} onChange={e => setTarget(e.target.value)} translate="no">{list.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
      {error && <p className="rp-error" role="alert">{error}</p>}
      <div className="rp-actions">
        <button type="button" className="home-btn primary" disabled={busy || !list?.length} onClick={() => void open()}>{busy ? L('Відкриваю…', 'Otevírám…') : L('Відкрити', 'Otevřít')}</button>
        <button type="button" className="home-btn" onClick={onClose}>{L('Закрити', 'Zavřít')}</button>
      </div>
      <p className="rp-note">{L('Власник — це ви зараз. Гість: відкрийте сайт у вікні інкогніто → «Спробувати без реєстрації».', 'Majitel jste teď vy. Host: otevřete web v anonymním okně → „Vyzkoušet bez registrace“.')}</p>
    </div>
  </div>
}
