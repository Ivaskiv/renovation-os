import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { autoGuestTour, isGuestUser, guestCopy, GUEST_TOUR_KEY } from '../src/domain/guest.ts'

const base = { guest: true, demoMode: false, touring: false, started: false }
test('guest tour starts by itself once, only for guests', () => {
  assert.equal(autoGuestTour(base), true)
  assert.equal(autoGuestTour({ ...base, guest: false }), false)
  assert.equal(autoGuestTour({ ...base, started: true }), false)
  assert.equal(autoGuestTour({ ...base, touring: true }), false)
  assert.equal(GUEST_TOUR_KEY('t1'), 'ros:guest-tour:t1')
})
test('only an anonymous Supabase user is a guest', () => {
  assert.equal(isGuestUser({ is_anonymous: true }), true)
  assert.equal(isGuestUser({ is_anonymous: false }), false)
  assert.equal(isGuestUser({}), false)
  assert.equal(isGuestUser(null), false)
})
test('guest texts exist in both languages', () => {
  for (const l of ['ua', 'cz']) for (const k of ['try', 'tryHint', 'banner', 'own', 'busy', 'tour']) assert.ok(guestCopy[l][k].length > 5)
})
test('login page offers the guest entry; access creates the guest company; Dashboard hides setup for guests', () => {
  const screen = readFileSync('src/features/auth/AuthScreen.tsx', 'utf8')
  assert.match(screen, /tryAsGuest\(\)/)
  assert.match(readFileSync('src/features/auth/useAuthForm.ts', 'utf8'), /signInAnonymously\(\)/)
  assert.match(readFileSync('src/features/auth/authorization.tsx', 'utf8'), /rpc\('start_guest_tenant'\)/)
  const dash = readFileSync('src/app/Dashboard.tsx', 'utf8')
  assert.match(dash, /!guest && showFirstRun/)
  assert.match(dash, /!guest && showDemoOffer/)
  assert.match(dash, /<GuestBanner/)
})
test('migration: guest-only RPC, Telegram blocked, cleanup scheduled, smaller AI cap', () => {
  const sql = readFileSync('supabase/migrations/20261230180000_guest_mode.sql', 'utf8')
  assert.match(sql, /is_anonymous/)
  assert.match(sql, /guest_blocks_telegram_codes/)
  assert.match(sql, /cron\.schedule\('purge-guests'/)
  assert.match(sql, /then 20 else 120/)
})
test('guest: Telegram hidden in the owner account; «own account» opens registration', () => {
  assert.match(readFileSync('src/features/account/OwnerAccount.tsx', 'utf8'), /identity\.guest \? /)
  assert.match(readFileSync('src/features/auth/AuthBoundary.tsx', 'utf8'), /form\.setRegister\(true\); signOut\(\)/)
  assert.match(readFileSync('src/app/Dashboard.tsx', 'utf8'), /onRegister \?\? onSignOut/)
})
test('guest tour does not wait for the objects list; banner can restart the tour', () => {
  const dash = readFileSync('src/app/Dashboard.tsx', 'utf8')
  assert.doesNotMatch(dash, /autoGuestTour\(\{ guest, ready/)
  assert.match(dash, /onTour=\{tourStep === null \? startTour : undefined\}/)
})
test('UX-09: «Пізніше» hides for this visit, «Більше не показувати» for good; DEMO card on top of Home', async () => {
  const { demoOfferSeen } = await import('../src/domain/demoOffer.ts')
  assert.equal(demoOfferSeen(null, null), false)
  assert.equal(demoOfferSeen('seen', null), true)
  assert.equal(demoOfferSeen(null, 'later'), true)
  const offer = readFileSync('src/app/home/DemoOffer.tsx', 'utf8')
  assert.match(offer, /Більше не показувати/)
  assert.match(offer, /ДЕМО і тур/)
  const home = readFileSync('src/app/home/HomeOverview.tsx', 'utf8')
  assert.ok(home.indexOf('home-demo-top') < home.indexOf('home-kpis'))
})
test('UX-10: the welcome window has a close button top right that acts like «Пізніше»', () => {
  const offer = readFileSync('src/app/home/DemoOffer.tsx', 'utf8')
  assert.match(offer, /className="modal-close do-close" aria-label=\{L\('Закрити', 'Zavřít'\)\} onClick=\{\(\) => onLater\(never\)\}/)
  assert.match(readFileSync('src/app/home/demoOffer.css', 'utf8'), /\.do-close\{position:absolute;top:var\(--space-3\);right:var\(--space-3\)\}/)
})
