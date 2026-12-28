/* First visit of a worker to the portal: the assistant explains three things in comic bubbles, once per device. */
import { useState } from 'react'
import assistant from '../../../references/renovation-ai-assistant-png.png'

const KEY = 'ros-portal-worker-intro'
const STEPS: [string, string][] = [
  ['Tady je váš rozvrh na 14 dní: kde a kdy pracujete. Klepnutím na adresu otevřete mapu.', 'Тут ваш графік на 14 днів: де і коли працюєте. Натисніть на адресу — відкриється карта.'],
  ['Každý večer v 18:00 vám Telegram bot pošle stavbu na zítra. Fotky z práce a účtenky posílejte botovi — zeptá se, ke které stavbě.', 'Щовечора о 18:00 Telegram-бот надішле об’єкт на завтра. Фото з роботи й чеки надсилайте боту — він спитає, до якого об’єкта.'],
  ['Něco nefunguje nebo máte nápad? Napište nám dole na stránce. Hezkou práci!', 'Щось не працює чи є ідея? Напишіть нам унизу сторінки. Гарної роботи!'],
]
const seen = () => { try { return localStorage.getItem(KEY) === '1' } catch { return true } }

export function WorkerIntro({ lang }: { lang: 'cz' | 'ua' }) {
  const [i, setI] = useState(() => (seen() ? -1 : 0))
  if (i < 0) return null
  const close = () => { try { localStorage.setItem(KEY, '1') } catch { /* private mode */ } setI(-1) }
  const L = (cz: string, ua: string) => (lang === 'ua' ? ua : cz)
  return <section className="pt-card pt-intro" aria-live="polite">
    <img src={assistant} alt="" />
    <div className="pt-intro-bubble"><small>{i + 1} / {STEPS.length}</small><p>{STEPS[i][lang === 'ua' ? 1 : 0]}</p>
      <div className="pt-actions"><button type="button" className="pt-primary" onClick={() => i === STEPS.length - 1 ? close() : setI(i + 1)}>{i === STEPS.length - 1 ? L('Rozumím', 'Зрозуміло') : L('Dál', 'Далі')}</button>
        {i < STEPS.length - 1 && <button type="button" onClick={close}>{L('Přeskočit', 'Пропустити')}</button>}</div></div>
  </section>
}
