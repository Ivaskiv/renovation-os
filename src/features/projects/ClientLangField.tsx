/* LANG-01 in «Нове замовлення»: the customer's phone and the language he gets everything in (portal, estimate PDF,
   messages). Picked from the phone (+420 → Čeština, +380 → Українська) until the owner chooses himself. */
import type { ClientLang } from '../../domain/clientLang'

export function ClientLangField({ language, phone, lang, picked, onPhone, onPick }: { language: 'ua' | 'cz'; phone: string; lang: ClientLang; picked: boolean; onPhone: (v: string) => void; onPick: (l: ClientLang) => void }) {
  const ua = language === 'ua'
  return <>
    <label>{ua ? 'Телефон замовника' : 'Telefon zákazníka'}<input type="tel" inputMode="tel" autoComplete="off" value={phone} placeholder="+420 …" onChange={e => onPhone(e.target.value)} /></label>
    <fieldset className="client-lang"><legend>{ua ? 'Мова спілкування із замовником' : 'Jazyk komunikace se zákazníkem'}</legend>
      <div className="client-lang-opts" role="group">{(['cz', 'ua'] as const).map(l => <button key={l} type="button" aria-pressed={lang === l} onClick={() => onPick(l)}>{l === 'cz' ? 'Čeština' : 'Українська'}</button>)}</div>
      <small>{picked ? (ua ? 'Ви пишете українською — замовник бачить усе цією мовою. Фактура й протокол — завжди чеською.' : 'Píšete ukrajinsky — zákazník vidí vše v tomto jazyce. Faktura a protokol jsou vždy česky.')
        : (ua ? 'Обрано автоматично за номером. Можна змінити.' : 'Vybráno automaticky podle čísla. Lze změnit.')}</small>
    </fieldset>
  </>
}
