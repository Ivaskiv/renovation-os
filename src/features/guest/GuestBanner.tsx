import { guestCopy } from '../../domain/guest'
import './guest.css'

/* GUEST-01: shown on every screen of a guest session. «Створити свій акаунт» signs the guest out to the login page. */
export function GuestBanner({ ua, onOwnAccount }: { ua: boolean; onOwnAccount: () => void }) {
  const g = guestCopy[ua ? 'ua' : 'cz']
  return <div className="guest-banner" role="status"><span>{g.banner}</span><button type="button" onClick={onOwnAccount}>{g.own}</button></div>
}
