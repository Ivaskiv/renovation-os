/* Finance & payouts page: the payroll month (hours → pay → checked → paid, travel compensation, CSV for the accountant).
   Customer invoices (P10): deadline calendar + monthly invoices, above the payroll. Calculations live in src/domain/payroll*.ts and travel.ts. */
import type { createClient } from '@supabase/supabase-js'
import { PayrollMonth } from '../crew/PayrollMonth'
import { CustomerBilling } from './CustomerBilling'
import { useState } from 'react'
import './finance.css'
import '../crew/crew.css'

type Props = { client: ReturnType<typeof createClient>; tenantId: string; language: 'ua' | 'cz'; onCrew: () => void }

export function FinanceWorkspace({ client, tenantId, language, onCrew }: Props) {
  const ua = language === 'ua'
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }))
  return <div className="content crew-page finance-page">
    <header className="home-head crew-head"><div><p className="home-eyebrow">{ua ? 'Рахунки клієнтам і строки оплат · години з графіка → виплата кожному' : 'Faktury zákazníkům a splatnosti · hodiny z rozvrhu → výplata'}</p><h1>{ua ? 'Фінанси та виплати' : 'Finance a výplaty'}</h1></div>
      <div className="home-head-actions"><button type="button" className="home-btn" onClick={onCrew}>{ua ? 'Бригада й форми роботи' : 'Tým a formy práce'}</button></div></header>
    <CustomerBilling client={client} tenantId={tenantId} language={language} today={today} />
    <section className="home-panel finance-payroll"><PayrollMonth client={client} tenantId={tenantId} language={language} /></section>
  </div>
}
