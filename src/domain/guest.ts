/* GUEST-01: a visitor can try the DEMO without registering (anonymous sign-in → own guest company, removed after 2 days).
   A guest skips the first-run setup and the welcome modal: the DEMO tour starts by itself, once per browser. */
export const GUEST_TOUR_KEY = (tenantId: string) => `ros:guest-tour:${tenantId}`
export const GUEST_DAYS = 2

export function isGuestUser(user: { is_anonymous?: unknown } | null | undefined): boolean {
  return user?.is_anonymous === true
}
/* Does not wait for the objects list: that list loads only on «Сьогодні», and a guest can land on any screen. */
export function autoGuestTour(a: { guest: boolean; demoMode: boolean; touring: boolean; started: boolean }): boolean {
  return a.guest && !a.demoMode && !a.touring && !a.started
}
export const guestCopy = {
  ua: { try: 'Спробувати без реєстрації', tryHint: 'ДЕМО-об’єкт і тур з Рулеткою. Дані гостя зникнуть через 2 дні.', banner: 'Гостьовий режим: це ДЕМО, дані зникнуть через 2 дні.', own: 'Створити свій акаунт', tour: 'Почати тур', busy: 'Гостьовий вхід зараз недоступний. Спробуйте пізніше або зареєструйтеся.', telegram: 'Telegram доступний після реєстрації.' },
  cz: { try: 'Vyzkoušet bez registrace', tryHint: 'DEMO zakázka a prohlídka s Metrinkou. Data hosta zmizí za 2 dny.', banner: 'Režim hosta: toto je DEMO, data zmizí za 2 dny.', own: 'Vytvořit vlastní účet', tour: 'Spustit prohlídku', busy: 'Vstup pro hosty teď není dostupný. Zkuste to později nebo se zaregistrujte.', telegram: 'Telegram je dostupný po registraci.' },
} as const
