import { TelegramLink } from './TelegramLink'
import { guestCopy } from '../../domain/guest'
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import type { Language } from '../estimates'
import { CompanyProfileEditor } from '../company/CompanyProfile'
import { readDeveloperSubscription } from '../subscriptions/service'
import type { DeveloperSubscription } from '../subscriptions/service'
import type { OwnerIdentity } from '../auth/types'
import { DeveloperPanel } from '../developer/DeveloperPanel'
import { FeedbackAdmin } from '../developer/FeedbackAdmin'
import { TestJourney } from '../developer/TestJourney'
import { readIsPlatformAdmin } from '../developer/service'

function developerGrantLabel(language: Language): string {
  return language === 'ua' ? 'Доступ розробника' : 'Vývojářský přístup'
}
export type AccountTab = 'profile' | 'company' | 'plans' | 'developer'
export function OwnerAccount({ identity, language, tab, onTab, plans, client, onNavigate }: { identity: OwnerIdentity; language: Language; tab: AccountTab; onTab: (tab: AccountTab) => void; plans: React.ReactNode; client: ReturnType<typeof createClient>; onNavigate?: (where: 'shifts' | 'finance') => void }) {
  const c = language === 'ua'
    ? { title: 'Кабінет власника', company: 'Компанія', owner: 'Роль', role: 'Власник', email: 'Електронна пошта', missing: 'Немає даних', subscription: 'Підписка', source: 'Джерело', status: 'Статус', loading: 'Перевіряємо підписку…', none: 'Запис підписки не знайдено.', unavailable: 'Не вдалося перевірити стан підписки.', plans: 'ОБЕРІТЬ ТАРИФ' }
    : { title: 'Účet majitele', company: 'Společnost', owner: 'Role', role: 'Vlastník', email: 'E-mail', missing: 'Bez údajů', subscription: 'Předplatné', source: 'Zdroj', status: 'Stav', loading: 'Ověřujeme předplatné…', none: 'Záznam předplatného nebyl nalezen.', unavailable: 'Stav předplatného nelze ověřit.', plans: 'VYBERTE TARIF' }
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [subscription, setSubscription] = useState<DeveloperSubscription | null>(null)
  useEffect(() => {
    let current = true
    readDeveloperSubscription(client, identity.tenantId).then(result => { if (current) { setSubscription(result); setState('ready') } }).catch(() => { if (current) setState('error') })
    return () => { current = false }
  }, [client, identity.tenantId])
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => { let live = true; void readIsPlatformAdmin(client).then(value => { if (live) setIsAdmin(value) }); return () => { live = false } }, [client])
  const tabs: { id: AccountTab; label: string }[] = language === 'ua' ? [{ id: 'profile', label: 'ПРОФІЛЬ' }, { id: 'company', label: 'РЕКВІЗИТИ КОМПАНІЇ' }, { id: 'plans', label: 'ТАРИФ' }] : [{ id: 'profile', label: 'PROFIL' }, { id: 'company', label: 'ÚDAJE SPOLEČNOSTI' }, { id: 'plans', label: 'TARIF' }]
  if (isAdmin) tabs.push({ id: 'developer', label: language === 'ua' ? 'РОЗРОБНИК' : 'VÝVOJÁŘ' })
  return <section className="owner-account"><h1>{c.title}</h1><div className="account-workspace"><nav className="account-tabs" aria-label={c.title}>{tabs.map(item => <button type="button" key={item.id} aria-current={tab === item.id ? 'page' : undefined} onClick={() => onTab(item.id)}>{item.label}</button>)}</nav><div className="account-content"><div hidden={tab !== 'profile'}><h2>{tabs[0].label}</h2><dl><div><dt>{c.company}</dt><dd>{identity.companyName}</dd></div><div><dt>{c.owner}</dt><dd>{c.role}</dd></div><div><dt>{c.email}</dt><dd>{identity.email || c.missing}</dd></div><div><dt>{c.subscription}</dt><dd>{state === 'loading' ? c.loading : state === 'error' ? c.unavailable : subscription?.plan ?? c.none}</dd></div>{state === 'ready' && subscription && <div><dt>{c.source}</dt><dd>{developerGrantLabel(language)}</dd></div>}</dl><button className="new-project-button" type="button" onClick={() => onTab('plans')}>{c.plans}</button></div><div hidden={tab !== 'company'}><CompanyProfileEditor client={client} tenantId={identity.tenantId} language={language} />{identity.guest ? <p className="account-note" role="status">{guestCopy[language === 'ua' ? 'ua' : 'cz'].telegram}</p> : <TelegramLink client={client} tenantId={identity.tenantId} />}</div>{tab === 'plans' && plans}{tab === 'developer' && isAdmin && <><TestJourney client={client} tenantId={identity.tenantId} ua={language === 'ua'} onOpen={where => onNavigate?.(where)} /><DeveloperPanel client={client} language={language} /><FeedbackAdmin client={client} language={language} /></>}</div></div></section>
}

