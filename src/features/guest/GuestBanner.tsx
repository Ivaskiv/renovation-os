import { guestCopy } from '../../domain/guest'
import './guest.css'

/* GUEST-01: shown on every screen of a guest session. «Створити свій акаунт» signs the guest out to the login page. */
export function GuestBanner({ ua, onOwnAccount, onTour }: { ua: boolean; onOwnAccount: () => void; onTour?: () => void }) {
  const g = guestCopy[ua ? 'ua' : 'cz']
  return <div className="guest-banner" role="status"><span>{g.banner}</span><span className="guest-banner-actions">{onTour && <button type="button" className="guest-tour" onClick={onTour}>{g.tour}</button>}<button type="button" onClick={onOwnAccount}>{g.own}</button></span></div>
}
