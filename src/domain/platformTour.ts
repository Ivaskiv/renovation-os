/* Platform tour (comic style): the assistant walks a new owner through every section on the ДЕМО company.
   Each step says where to go (a sidebar section, or the ДЕМО object on a given stage), what to point at
   (a CSS selector; falls back to the page title) and what the assistant says. Pure data + progress rules. */
export type TourSection = 'overview' | 'projects' | 'shifts' | 'handover' | 'finance' | 'dna' | 'invoices' | 'growth' | 'reports'
export type TourStep = {
  id: string
  go: { section: TourSection } | { demoObject: 1 | 2 | 3 | 4 }
  at: string[]                     // selectors, first found wins; none → bubble in the middle
  say: [string, string]            // UA, CZ
  mood?: 'hello' | 'point' | 'wow' | 'tip' | 'done'
  needsDemo?: boolean
  preview?: 'worker' | 'customer'  // ROLES-01: the bubble gets «See it as …» (look-only page of that role)
}

export const TOUR: TourStep[] = [
  { id: 'hello', go: { section: 'overview' }, at: [], mood: 'hello', say: [
    'Привіт! Я Рулетка — ваша помічниця. За 5 хвилин покажу всю платформу на ДЕМО-компанії: об’єкт, бригаду, графік, гроші. Нічого з ДЕМО не рахується у ваших цифрах, а видалити його можна одним кліком.',
    'Ahoj! Jsem Metrinka, vaše asistentka. Za 5 minut vám ukážu celou platformu na DEMO firmě: stavbu, partu, rozvrh, peníze. Nic z DEMA se nepočítá do vašich čísel a smažete ho jedním klikem.'] },
  { id: 'demo', go: { section: 'overview' }, at: ['.home-list', '.home-panel'], mood: 'wow', needsDemo: true, say: [
    'Готово! Я створила «ДЕМО · Квартира Прага 9» з кошторисом, трьох працівників, графік на 5 тижнів, табель і дві фактури. Ось він у списку об’єктів.',
    'Hotovo! Vytvořila jsem «ДЕМО · Квартира Прага 9» s rozpočtem, tři pracovníky, rozvrh na 5 týdnů, docházku a dvě faktury. Tady je v seznamu staveb.'] },
  { id: 'home', go: { section: 'overview' }, at: ['.home-kpis'], mood: 'point', say: [
    'Головна — чотири цифри дня: активні об’єкти, хто сьогодні на об’єктах, що отримано і що потребує уваги. Сюди варто дивитися щоранку.',
    'Přehled — čtyři čísla dne: aktivní stavby, kdo je dnes na stavbách, co přišlo a co vyžaduje pozornost. Sem se dívejte každé ráno.'] },
  { id: 'estimate', go: { demoObject: 1 }, at: ['#sec-estimate'], mood: 'point', say: [
    'Це кошторис об’єкта: роботи, кількість, ціна. Його можна імпортувати з Excel або Google Sheets, а замовнику він піде чеською — переклад бере зі «Словника ДНК».',
    'Tohle je rozpočet stavby: práce, množství, cena. Lze ho načíst z Excelu nebo Google Sheets a zákazníkovi půjde česky — překlad bere ze «Slovníku DNA».'] },
  { id: 'profit', go: { demoObject: 1 }, at: ['#sec-profit'], mood: 'tip', say: [
    '«Скільки лишається» — моя улюблена частина 😉 По кожній роботі: скільки годин, скільки отримає працівник і скільки лишиться вам. Норми вже типові — свої впишете один раз.',
    '«Kolik zbývá» — moje oblíbená část 😉 U každé práce: kolik hodin, kolik dostane pracovník a kolik zbude vám. Normy jsou typické — své zadáte jednou.'] },
  { id: 'send', go: { demoObject: 2 }, at: ['#sec-portal', '#sec-send'], mood: 'point', say: [
    'Замовник отримує посилання на свій портал: бачить кошторис і погоджує його кнопкою. Без пошти й дзвінків.',
    'Zákazník dostane odkaz na svůj portál: vidí rozpočet a schválí ho tlačítkem. Bez e-mailů a telefonátů.'] },
  { id: 'invoices', go: { demoObject: 4 }, at: ['#sec-invoices'], mood: 'point', say: [
    'Рахунки: аванс, фактура за місяць і кінцева. Номер і реквізити ставляться самі, PDF — одним кліком. Тут уже є оплачений аванс ДЕМО.',
    'Faktury: záloha, měsíční a konečná. Číslo a údaje se doplní samy, PDF jedním klikem. Tady už je zaplacená DEMO záloha.'] },
  { id: 'crew', go: { section: 'shifts' }, at: ['.cs-grid', '.home-panel', '.crew-head'], mood: 'point', say: [
    'Бригада → Графік: хто де працює кожного дня. Працівника можна додати голосом — просто надиктуйте ім’я, ставку й телефон. Увечері кожен отримає в Telegram свій об’єкт на завтра.',
    'Parta → Rozvrh: kdo kde pracuje každý den. Pracovníka přidáte hlasem — nadiktujte jméno, sazbu a telefon. Večer každý dostane v Telegramu svou stavbu na zítra.'] },
  { id: 'worker-view', go: { section: 'shifts' }, at: ['.cs-grid', '.home-panel'], mood: 'tip', preview: 'worker', say: [
    'А що бачить працівник? Ви нічого не пересилаєте вручну: щовечора о 18:00 бот сам надсилає кожному його об’єкт на завтра, а за посиланням він бачить свій графік на 2 тижні. Натисніть «Подивитися очима працівника».',
    'A co vidí pracovník? Nic ručně neposíláte: každý večer v 18:00 bot sám pošle každému jeho stavbu na zítra a přes odkaz vidí svůj rozvrh na 2 týdny. Klikněte na „Podívat se očima pracovníka“.'] },
  { id: 'handover', go: { section: 'handover' }, at: ['.ho-page .inv-panel', '.home-head'], mood: 'point', say: [
    'Об’єкти → Приймання: протокол здачі з роботами кошторису, недоробки з фото, PDF чеською. Замовник підтверджує його у своєму порталі.',
    'Stavby → Přejímky: předávací protokol s pracemi z rozpočtu, vady s fotkami, PDF česky. Zákazník ho potvrdí ve svém portálu.'] },
  { id: 'finance', go: { section: 'finance' }, at: ['.bill', '.finance-payroll', '.home-head'], mood: 'point', say: [
    'Бригада → Зарплати: календар оплат і зарплата за місяць — години з графіка, форма роботи (DPP, HPP, OSVČ) і скільки на руки кожному.',
    'Parta → Výplaty: kalendář plateb a mzdy za měsíc — hodiny z rozvrhu, forma práce (DPP, HPP, OSVČ) a kolik dostane každý.'] },
  { id: 'dna', go: { section: 'dna' }, at: ['.dna-heading', '.dna-page'], mood: 'tip', say: [
    'Ще → Мої роботи й ціни — ваші слова й переклади. Пишете українською, а документи для замовника виходять чеською. «+ Термін» — додати своє.',
    'Další → Moje práce a ceny — vaše slova a překlady. Píšete svým jazykem a dokumenty pro zákazníka vycházejí česky. «+ Termín» — přidat vlastní.'] },
  { id: 'all-invoices', go: { section: 'invoices' }, at: ['.inv-kpis', '.home-head'], mood: 'point', say: [
    'Фактури — усі рахунки всіх об’єктів в одному місці: хто винен, скільки прострочено, позначка «Оплачено» прямо в рядку.',
    'Faktury — všechny faktury všech staveb na jednom místě: kdo dluží, co je po splatnosti, «Zaplaceno» přímo v řádku.'] },
  { id: 'growth', go: { section: 'growth' }, at: ['.gr-page .inv-panel', '.home-head'], mood: 'wow', say: [
    'Ще → Як заробити більше: підказую, де гроші: прострочки, роботи з малим прибутком і до якої ціни їх підняти, кого попросити про відгук, готові оголошення для нових замовлень.',
    'Další → Jak vydělat víc: radím, kde jsou peníze: dluhy, málo ziskové práce a na jakou cenu je zvednout, koho požádat o recenzi, hotové inzeráty pro nové zakázky.'] },
  { id: 'reports', go: { section: 'reports' }, at: ['.inv-kpis', '.home-head'], mood: 'point', say: [
    'Звітність: прибуток по кожному об’єкту за місяць або за весь час і Excel для бухгалтера. Чеки з Telegram підтверджуєте тут — і вони йдуть у витрати.',
    'Výkazy: zisk každé stavby za měsíc nebo celkově a Excel pro účetní. Účtenky z Telegramu zde potvrdíte — a započtou se do nákladů.'] },
  { id: 'telegram', go: { section: 'overview' }, at: ['.sidebar-bottom', '.owner-account-link'], mood: 'tip', say: [
    'Ще Telegram-бот: зранку зведення дня, сповіщення про оплати й підписи, а бригада надсилає фото й чеки — бот сам спитає, до якого об’єкта. Підключається в «Кабінеті власника».',
    'A Telegram bot: ráno přehled dne, upozornění na platby a podpisy a parta posílá fotky a účtenky — bot se sám zeptá, ke které stavbě. Připojíte v «Účtu majitele».'] },
  { id: 'done', go: { section: 'overview' }, at: ['.home-demo', '.sidebar-feedback'], mood: 'done', say: [
    'Ось і все! ДЕМО можна лишити й гратися або видалити кнопкою «Видалити ДЕМО». Коли будете готові — створіть свій перший об’єкт. А ідеї й помилки пишіть у «Відгуки» 💬',
    'To je vše! DEMO si můžete nechat a zkoušet, nebo ho smazat tlačítkem «Smazat DEMO». Až budete připraveni — vytvořte první stavbu. Nápady a chyby pište do «Napište nám» 💬'] },
]

export const tourKey = (tenantId: string) => 'ros-tour:' + tenantId
export type TourProgress = { step: number; done: boolean }

export function readProgress(raw: string | null): TourProgress {
  try { const v = JSON.parse(raw ?? ''); if (Number.isInteger(v?.step) && v.step >= 0 && v.step < TOUR.length) return { step: v.step, done: !!v.done } } catch { /* fresh */ }
  return { step: 0, done: false }
}
export const clampStep = (n: number) => Math.min(Math.max(0, n), TOUR.length - 1)

/* On a phone / in Telegram the bubble folds into a small chip after the text has had time to be read,
   so the screen it talks about stays visible. About 15 characters a second, never under 6 s or over 10 s. */
export const NARROW_TOUR = 700
export const readMs = (text: string) => Math.min(10000, Math.max(6000, Math.round(text.length / 15 * 1000)))
