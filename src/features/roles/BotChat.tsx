import type { BotMsg } from '../../domain/botPreview'

/* ROLES-02: the worker's Telegram chat as it looks in the app (texts from the bot itself, Ukrainian like the bot). */
export function BotChat({ messages, ua }: { messages: BotMsg[]; ua: boolean }) {
  return <section className="rp-chat" aria-label="Telegram">
    <header className="rp-chat-head"><b>RENOVATION OS | STAVBY</b><small>{ua ? 'бот · так бачить працівник' : 'bot · takto to vidí pracovník'}</small></header>
    <p className="rp-chat-note">{ua ? 'Бот пише мовою Telegram працівника. Кнопки тут не натискаються — це показ.' : 'Bot píše jazykem Telegramu pracovníka. Tlačítka tu nefungují — je to ukázka.'}</p>
    <ol className="rp-chat-list" translate="no">
      {messages.map((m, i) => <li key={i} className={'rp-msg ' + m.from}>
        {m.at && <span className="rp-msg-at">{m.at}</span>}
        {m.photo ? <span className="rp-msg-photo" aria-label={ua ? 'фото' : 'fotka'}>🖼</span> : m.silent ? <p className="rp-msg-silent" translate="yes">{ua ? 'На завтра роботи немає — увечері бот нічого не надсилає.' : 'Na zítra není práce — večer bot nic nepošle.'}</p> : <p>{m.text}</p>}
        {m.buttons && <span className="rp-msg-btns">{m.buttons.map((row, r) => <span key={r} className="rp-msg-row">{row.map(b => <span key={b} className="rp-msg-btn">{b}</span>)}</span>)}</span>}
      </li>)}
    </ol>
  </section>
}
