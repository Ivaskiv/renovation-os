import { useRef, useState } from 'react'
import './App.css'
import { previewSheet } from './xlsxPreview'
import type { ImportPreview } from './xlsxPreview'
import type { Sheet } from 'read-excel-file/universal'

type Language = 'ua' | 'cz'
type Section = 'overview' | 'projects' | 'shifts' | 'finance' | 'more'

const copy = {
  ua: {
    nav: ['ГОЛОВНА', "ОБ'ЄКТИ", 'ЗМІНИ', 'ФІНАНСИ', 'ЩЕ'],
    workspace: 'РОБОЧИЙ ПРОСТІР', owner: 'Кабінет власника', preview: 'PREVIEW 01 · TEST DATA',
    title: 'Все під контролем.', subtitle: 'Ваш бізнес в одному місці. Почніть з огляду об’єктів та роботи команди.',
    overview: 'ОГЛЯД', overviewNote: 'Тестові дані · не відображають поточний стан бізнесу',
    metrics: ['Тестові об’єкти', 'Кошторис', 'Призначені працівники', 'Баланс зарплат'],
    metricNotes: ['У цьому просторі', 'З тестового кошторису', 'Дані відсутні', 'Дані відсутні'], noData: 'Немає даних',
    actionsTitle: 'Швидкі дії', actionsSubtitle: 'Усе необхідне для початку роботи',
    actions: ['НОВА STAVBA', 'ПЛАНУВАТИ ЗМІНУ', 'ПІДТВЕРДИТИ ГОДИНИ', 'СТВОРИТИ ФАКТУРУ'],
    actionInfo: 'Це демонстраційний перегляд. Дія поки недоступна, дані не створюються і не зберігаються.', close: 'Закрити',
    projectsTitle: 'Ваші об’єкти', projectsSubtitle: 'Тестовий об’єкт з імпортованого кошторису', allProjects: '1 ТЕСТОВИЙ ОБ’ЄКТ',
    projectType: 'ТЕСТОВИЙ ОБ’ЄКТ', estimate: 'КОШТОРИС', details: 'ДЕТАЛІ ОБ’ЄКТА', hide: 'ЗГОРНУТИ',
    source: 'Джерело кошторису', sourceValue: 'Excel · аркуш «Копія аркуша kralupy2»', estimateDisclaimer: 'Це історичний кошторис, а не підтверджений дохід, отримані кошти чи прибуток.',
    shiftsTitle: 'Зміни', shiftsText: 'Запланованих змін поки немає.', shiftsHint: 'Тут з’явиться розклад команди, коли зміни будуть додані.',
    financeTitle: 'Фінанси', financeText: 'Фінансових даних поки немає.', financeHint: 'Тут з’явиться фінансовий огляд, коли будуть доступні підтверджені дані.',
    listTitle: "Будівельні об'єкти", listSubtitle: 'Тестовий перелік об’єктів і доступних даних', search: 'Пошук за назвою', searchPlaceholder: 'Назва об’єкта', status: 'Статус', allStatuses: 'Усі статуси', unknownStatus: 'Статус невідомий', noResults: 'Об’єктів не знайдено. Спробуйте інший пошук або фільтр.', historicalEstimate: 'Історичний кошторис', actualCosts: 'Фактичні витрати', workers: 'Призначені працівники', profit: 'Прибуток', client: 'Інформація про клієнта', costsPayments: 'Витрати та платежі',
    footer: 'ПРОСТІР ДЛЯ БУДІВЕЛЬНОГО БІЗНЕСУ', more: 'Більше можливостей з’явиться в наступних версіях.',
  },
  cz: {
    nav: ['PŘEHLED', 'STAVBY', 'SMĚNY', 'FINANCE', 'DALŠÍ'],
    workspace: 'PRACOVNÍ PROSTOR', owner: 'Účet majitele', preview: 'PREVIEW 01 · TESTOVACÍ DATA',
    title: 'Všechno pod kontrolou.', subtitle: 'Vaše podnikání na jednom místě. Začněte přehledem staveb a práce týmu.',
    overview: 'PŘEHLED', overviewNote: 'Testovací data · neodrážejí aktuální stav podnikání',
    metrics: ['Testovací stavby', 'Rozpočet', 'Přiřazení pracovníci', 'Mzdový zůstatek'],
    metricNotes: ['V tomto prostoru', 'Z testovacího rozpočtu', 'Údaje nejsou k dispozici', 'Údaje nejsou k dispozici'], noData: 'Bez údajů',
    actionsTitle: 'Rychlé akce', actionsSubtitle: 'Vše potřebné pro začátek',
    actions: ['NOVÁ STAVBA', 'NAPLÁNOVAT SMĚNU', 'POTVRDIT HODINY', 'VYTVOŘIT FAKTURU'],
    actionInfo: 'Toto je demonstrační náhled. Akce zatím není dostupná a žádná data se nevytvářejí ani neukládají.', close: 'Zavřít',
    projectsTitle: 'Vaše stavby', projectsSubtitle: 'Testovací stavba z importovaného rozpočtu', allProjects: '1 TESTOVACÍ STAVBA',
    projectType: 'TESTOVACÍ STAVBA', estimate: 'ROZPOČET', details: 'DETAIL STAVBY', hide: 'SKRÝT DETAIL',
    source: 'Zdroj rozpočtu', sourceValue: 'Excel · list „Копія аркуша kralupy2“', estimateDisclaimer: 'Jde o historický rozpočet, nikoli o potvrzené výnosy, přijaté peníze ani zisk.',
    shiftsTitle: 'Směny', shiftsText: 'Zatím nejsou naplánované žádné směny.', shiftsHint: 'Po přidání směn se zde zobrazí rozvrh týmu.',
    financeTitle: 'Finance', financeText: 'Zatím nejsou k dispozici žádné finanční údaje.', financeHint: 'Finanční přehled se zobrazí, až budou dostupné potvrzené údaje.',
    listTitle: 'Stavby', listSubtitle: 'Testovací seznam staveb a dostupných údajů', search: 'Hledat podle názvu', searchPlaceholder: 'Název stavby', status: 'Stav', allStatuses: 'Všechny stavy', unknownStatus: 'Stav neznámý', noResults: 'Žádné stavby nebyly nalezeny. Zkuste jiné hledání nebo filtr.', historicalEstimate: 'Historický rozpočet', actualCosts: 'Skutečné náklady', workers: 'Přiřazení pracovníci', profit: 'Zisk', client: 'Informace o klientovi', costsPayments: 'Náklady a platby',
    footer: 'PROSTOR PRO STAVEBNÍ PODNIKÁNÍ', more: 'Další možnosti budou dostupné v příštích verzích.',
  },
}

const sections: Section[] = ['overview', 'projects', 'shifts', 'finance', 'more']
const icons = ['▦', '▤', '◷', '◫', '···']

type CostSection = 'work' | 'labor' | 'materials' | 'transport' | 'other'
type DraftRow = { id: number; description: string; quantity: string; unit: string; rate: string; purchaser: string }

// Descriptions and units are copied from the indicated historical source rows, not current prices.
const workCatalog = [
  { description: 'burani dlazby a okladu', unit: 'hod.', source: 'byt Cakovice · B6/E6' },
  { description: 'uklid stavby', unit: 'hod.', source: 'byt Cakovice · B8/E8' },
  { description: 'škrabani zdi', unit: 'hod.', source: 'byt Cakovice · B22/E22' },
  { description: 'perlinka a štuk', unit: 'm²', source: 'byt Cakovice · B23/E23' },
  { description: 'sterkovani zdi', unit: 'm²', source: 'byt Cakovice · B24/E24' },
  { description: 'nivelacka chodba', unit: 'm²', source: 'byt Cakovice · B25/E25' },
  { description: 'parapety montaz', unit: 'ks', source: 'fasada Cakovice · B23/E23' },
  { description: 'malovani bytu komplet vcetne z bilou barvou', unit: '', source: 'byt Cakovice · B10/E10' },
] as const
function searchWorkCatalog(query: string) {
  const normalized = query.trim().toLocaleLowerCase()
  return workCatalog.filter(item => item.description.toLocaleLowerCase().includes(normalized))
}
function newWorkRow(id: number, item?: { description: string; unit: string }): DraftRow {
  return { id, description: item?.description ?? '', quantity: '', unit: item?.unit ?? '', rate: '', purchaser: '' }
}
function appendDraftRow(rows: DraftRow[], id: number, item?: { description: string; unit: string }): DraftRow[] {
  return [...rows, newWorkRow(id, item)]
}
function selectWorkItem(rows: DraftRow[], id: number, item: { description: string; unit: string }): DraftRow[] {
  return rows.map(row => row.id === id ? { ...row, description: item.description, unit: item.unit } : row)
}

const calculatorCopy = {
  ua: { catalogButton: 'КАТАЛОГ', catalogSearch: 'Пошук роботи в каталозі', catalogHint: 'Назви та одиниці з історичних аркушів. Перевірте відповідність для вашого об’єкта; ціни не заповнюються.', catalogEmpty: 'Роботу не знайдено. Додайте нову роботу нижче.', newWork: 'ДОДАТИ НОВУ РОБОТУ', catalogSelect: 'ДОДАТИ', catalogNoUnit: 'Одиницю не вказано', contractPrice: 'Договірна ціна', contractHint: 'Введіть ціну договору вручну. Історичний кошторис не використовується як ціна договору.', costBreakdown: 'Структура витрат', expectedProfit: 'Очікуваний прибуток', expectedMargin: 'Очікувана маржа', confirmedProfit: 'Підтверджений прибуток', marginUnavailable: 'Не визначено для нульової ціни', open: 'ВІДКРИТИ КАЛЬКУЛЯТОР', close: 'ЗАКРИТИ КАЛЬКУЛЯТОР', title: 'Калькулятор витрат', notice: 'TEST · Чернетка лише для перегляду. Дані не зберігаються і зникнуть після закриття калькулятора або виходу з об’єктів.', precision: 'Вводьте невід’ємні числа з точністю до 2 знаків після коми. За наявності незаповненого або некоректного рядка відповідний підсумок не показується.', work: 'Роботи', labor: 'Праця', materials: 'Матеріали', transport: 'Транспорт підрядника', other: 'Інші витрати', description: 'Опис', worker: 'Позначення працівника', quantity: 'Кількість', hours: 'Години', unit: 'Одиниця', unitPrice: 'Ціна за одиницю, Kč', hourly: 'Ставка за годину, Kč', unitCost: 'Вартість за одиницю, Kč', amount: 'Сума, Kč', purchaser: 'Хто оплачує', select: 'Оберіть', contractor: 'Підрядник', client: 'Клієнт', add: 'ДОДАТИ РЯДОК', remove: 'ВИДАЛИТИ РЯДОК', lineTotal: 'Сума рядка', noRows: 'Рядків ще немає.', incomplete: 'Заповніть усі поля коректно', summary: 'Підсумок чернетки', draft: 'Прогноз витрат підрядника', materialsTotal: 'Усі матеріали, включно з оплаченими клієнтом', actual: 'Фактичні затверджені витрати', payments: 'Платежі клієнта', empty: 'Немає даних', note: 'Прогноз базується лише на введених чернеткових даних і не підтверджує фактичні витрати. Роботи показані окремо і не входять до витрат підрядника.', workTotal: 'Сума робіт', laborTotal: 'Вартість праці', contractorMaterials: 'Матеріали підрядника', transportTotal: 'Транспорт підрядника', otherTotal: 'Інші витрати' },
  cz: { catalogButton: 'KATALOG', catalogSearch: 'Hledat práci v katalogu', catalogHint: 'Názvy a jednotky pocházejí z historických listů. Ověřte jejich vhodnost pro svou stavbu; ceny se nedoplňují.', catalogEmpty: 'Práce nebyla nalezena. Přidejte novou práci níže.', newWork: 'PŘIDAT NOVOU PRÁCI', catalogSelect: 'PŘIDAT', catalogNoUnit: 'Jednotka neuvedena', contractPrice: 'Smluvní cena', contractHint: 'Zadejte smluvní cenu ručně. Historický rozpočet se jako smluvní cena nepoužívá.', costBreakdown: 'Přehled nákladů', expectedProfit: 'Očekávaný zisk', expectedMargin: 'Očekávaná marže', confirmedProfit: 'Potvrzený zisk', marginUnavailable: 'Při nulové ceně nelze určit', open: 'OTEVŘÍT KALKULAČKU', close: 'ZAVŘÍT KALKULAČKU', title: 'Kalkulačka nákladů', notice: 'TEST · Neuložený náhled. Údaje se neukládají a po zavření kalkulačky nebo opuštění staveb zmizí.', precision: 'Zadejte nezáporná čísla nejvýše na 2 desetinná místa. Při neúplném nebo neplatném řádku se příslušný součet nezobrazí.', work: 'Práce', labor: 'Pracovní síla', materials: 'Materiál', transport: 'Doprava dodavatele', other: 'Ostatní náklady', description: 'Popis', worker: 'Označení pracovníka', quantity: 'Množství', hours: 'Hodiny', unit: 'Jednotka', unitPrice: 'Cena za jednotku, Kč', hourly: 'Hodinová sazba, Kč', unitCost: 'Cena za jednotku, Kč', amount: 'Částka, Kč', purchaser: 'Hradí', select: 'Vyberte', contractor: 'Dodavatel', client: 'Klient', add: 'PŘIDAT ŘÁDEK', remove: 'ODEBRAT ŘÁDEK', lineTotal: 'Celkem za řádek', noRows: 'Zatím žádné řádky.', incomplete: 'Vyplňte správně všechna pole', summary: 'Souhrn návrhu', draft: 'Odhad nákladů dodavatele', materialsTotal: 'Veškerý materiál včetně hrazeného klientem', actual: 'Skutečné schválené náklady', payments: 'Platby klienta', empty: 'Bez údajů', note: 'Odhad vychází pouze ze zadaného návrhu a nepotvrzuje skutečné náklady. Práce jsou uvedeny zvlášť a nejsou zahrnuty do nákladů dodavatele.', workTotal: 'Celkem práce', laborTotal: 'Náklady na pracovní sílu', contractorMaterials: 'Materiál dodavatele', transportTotal: 'Doprava dodavatele', otherTotal: 'Ostatní náklady' },
}

// Values accept at most two decimal places; each line is rounded once to haléře.
function hundredths(value: string): bigint | null {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0')) : null
}
function money(value: bigint): string {
  const absolute = value < 0n ? -value : value
  return `${value < 0n ? '−' : ''}${new Intl.NumberFormat('cs-CZ').format(absolute / 100n)},${(absolute % 100n).toString().padStart(2, '0')} Kč`
}
function rowTotal(row: DraftRow, section: CostSection): bigint | null {
  const rate = hundredths(row.rate)
  if (!row.description.trim() || rate === null || (section === 'work' && !row.unit.trim()) || (section === 'materials' && !row.purchaser)) return null
  if (section === 'transport' || section === 'other') return rate
  const quantity = hundredths(row.quantity)
  return quantity === null ? null : (quantity * rate + 50n) / 100n
}

function sectionSum(rows: DraftRow[], section: CostSection, contractorOnly = false): bigint | null {
  if (rows.length === 0) return null
  const values = rows.map(row => rowTotal(row, section))
  if (values.some(value => value === null)) return null
  return values.reduce<bigint>((total, value, index) => total + (contractorOnly && rows[index].purchaser !== 'contractor' ? 0n : value ?? 0n), 0n)
}
function forecastCost(rows: Record<CostSection, DraftRow[]>): bigint | null {
  const sections: CostSection[] = ['labor', 'materials', 'transport', 'other']
  if (!sections.some(section => rows[section].length > 0) || sections.some(section => rows[section].length > 0 && sectionSum(rows[section], section) === null)) return null
  return sections.reduce((total, section) => total + (sectionSum(rows[section], section, section === 'materials') ?? 0n), 0n)
}
function expectedProfit(price: bigint | null, cost: bigint | null): bigint | null {
  return price === null || cost === null ? null : price - cost
}
function margin(profit: bigint, price: bigint): string | null {
  if (price === 0n) return null
  const magnitude = profit < 0n ? -profit : profit
  const basisPoints = (magnitude * 10000n + price / 2n) / price
  return `${profit < 0n && basisPoints !== 0n ? '−' : ''}${new Intl.NumberFormat('cs-CZ').format(basisPoints / 100n)},${(basisPoints % 100n).toString().padStart(2, '0')} %`
}

function WorkName({ row, index, c, update, select }: { row: DraftRow; index: number; c: typeof calculatorCopy.ua; update: (value: string) => void; select: (item: { description: string; unit: string }) => void }) {
  const [query, setQuery] = useState('')
  const dropdown = useRef<HTMLDetailsElement>(null)
  const matches = searchWorkCatalog(query)
  return <div className="work-name"><input aria-label={`${c.work} ${index + 1}`} value={row.description} onChange={event => update(event.target.value)} /><details className="work-dropdown" ref={dropdown}><summary>{c.catalogButton}</summary><div className="work-dropdown-panel"><label>{c.catalogSearch}<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label><p>{c.catalogHint}</p><div className="work-dropdown-results">{matches.map(item => <button type="button" key={item.source} onClick={() => { select(item); setQuery(''); if (dropdown.current) dropdown.current.open = false }}><strong>{item.description}</strong><small>{item.unit || c.catalogNoUnit} · {item.source}</small></button>)}{matches.length === 0 && <p>{c.catalogEmpty}</p>}</div></div></details></div>
}

function Calculator({ language }: { language: Language }) {
  const c = calculatorCopy[language]
  const nextId = useRef(0)
  const [contractPrice, setContractPrice] = useState('')
  const [rows, setRows] = useState<Record<CostSection, DraftRow[]>>({ work: [], labor: [], materials: [], transport: [], other: [] })
  const groups: CostSection[] = ['work', 'labor', 'materials', 'transport', 'other']
  function update(section: CostSection, id: number, field: keyof DraftRow, value: string) {
    setRows(previous => ({ ...previous, [section]: previous[section].map(row => row.id === id ? { ...row, [field]: value } : row) }))
  }
  function add(section: CostSection, item?: { description: string; unit: string }) {
    const id = nextId.current++
    setRows(previous => ({ ...previous, [section]: appendDraftRow(previous[section], id, item) }))
  }
  function selectWork(id: number, item: { description: string; unit: string }) {
    setRows(previous => ({ ...previous, work: selectWorkItem(previous.work, id, item) }))
  }
  const sum = (section: CostSection, contractorOnly = false) => sectionSum(rows[section], section, contractorOnly)
  const draft = forecastCost(rows)
  const price = hundredths(contractPrice)
  const profit = expectedProfit(price, draft)
  const display = (value: bigint | null) => value === null ? c.empty : money(value)
  return <section className="calculator" aria-label={c.title}>
    <div className="calculator-heading"><span className="section-kicker">PREVIEW 03 · TEST</span><h2>{c.title}</h2><p>{c.notice}</p><p>{c.precision}</p></div>
    <section className="calculator-section"><h3>{c.contractPrice}</h3><p className="financial-hint">{c.contractHint}</p><div className="calculator-fields contract-field"><label>{c.contractPrice}, Kč<input inputMode="decimal" value={contractPrice} onChange={event => setContractPrice(event.target.value)} aria-invalid={contractPrice !== '' && price === null} /></label></div></section>
    <div className="financial-section-heading"><span className="section-kicker">02</span><h3>{c.costBreakdown}</h3></div>
    {groups.map(section => <section className="calculator-section" key={section}>
      <div className="calculator-section-heading"><h3>{c[section]}</h3><button type="button" className="details-button" onClick={() => add(section)}>+ {section === 'work' ? c.newWork : c.add}</button></div>
      {section === 'work' && rows.work.length > 0 && <div className="work-table-wrap"><table className="work-table"><thead><tr><th scope="col">{c.work}</th><th scope="col">{c.quantity}</th><th scope="col">{c.unit}</th><th scope="col">{c.unitPrice}</th><th scope="col">{c.lineTotal}</th><th scope="col"><span className="work-visually-hidden">{c.remove}</span></th></tr></thead><tbody>{rows.work.map((row, index) => <tr key={row.id}><td data-label={c.work}><WorkName row={row} index={index} c={c} update={value => update('work', row.id, 'description', value)} select={item => selectWork(row.id, item)} /></td><td data-label={c.quantity}><input aria-label={`${c.quantity} ${index + 1}`} inputMode="decimal" value={row.quantity} onChange={event => update('work', row.id, 'quantity', event.target.value)} aria-invalid={row.quantity !== '' && hundredths(row.quantity) === null} /></td><td data-label={c.unit}><input aria-label={`${c.unit} ${index + 1}`} value={row.unit} onChange={event => update('work', row.id, 'unit', event.target.value)} /></td><td data-label={c.unitPrice}><input aria-label={`${c.unitPrice} ${index + 1}`} inputMode="decimal" value={row.rate} onChange={event => update('work', row.id, 'rate', event.target.value)} aria-invalid={row.rate !== '' && hundredths(row.rate) === null} /></td><td data-label={c.lineTotal}><output aria-live="polite">{rowTotal(row, 'work') === null ? c.empty : display(rowTotal(row, 'work'))}</output></td><td><button type="button" className="calculator-remove work-remove" aria-label={`${c.remove} ${index + 1}`} onClick={() => setRows(previous => ({ ...previous, work: previous.work.filter(item => item.id !== row.id) }))}>{c.remove}</button></td></tr>)}</tbody></table></div>}
      {rows[section].length === 0 && <p className="calculator-empty">{c.noRows}</p>}
      {section !== 'work' && rows[section].map((row, index) => <div className="calculator-row" key={row.id}>
        <div className="calculator-row-top"><strong>{String(index + 1).padStart(2, '0')}</strong><button type="button" className="calculator-remove" onClick={() => setRows(previous => ({ ...previous, [section]: previous[section].filter(item => item.id !== row.id) }))}>{c.remove}</button></div>
        <div className="calculator-fields">
          <label>{section === 'labor' ? c.worker : c.description}<input value={row.description} onChange={event => update(section, row.id, 'description', event.target.value)} /></label>
          {section !== 'transport' && section !== 'other' && <label>{section === 'labor' ? c.hours : c.quantity}<input inputMode="decimal" value={row.quantity} onChange={event => update(section, row.id, 'quantity', event.target.value)} aria-invalid={row.quantity !== '' && hundredths(row.quantity) === null} /></label>}
          <label>{section === 'labor' ? c.hourly : section === 'materials' ? c.unitCost : c.amount}<input inputMode="decimal" value={row.rate} onChange={event => update(section, row.id, 'rate', event.target.value)} aria-invalid={row.rate !== '' && hundredths(row.rate) === null} /></label>
          {section === 'materials' && <label>{c.purchaser}<select value={row.purchaser} onChange={event => update(section, row.id, 'purchaser', event.target.value)}><option value="">{c.select}</option><option value="contractor">{c.contractor}</option><option value="client">{c.client}</option></select></label>}
        </div><p className="calculator-line-total">{c.lineTotal}: <strong>{rowTotal(row, section) === null ? c.incomplete : display(rowTotal(row, section))}</strong></p>
      </div>)}
    </section>)}
    <section className="calculator-summary"><h3>{c.summary}</h3><div className="calculator-summary-grid">{[[c.workTotal, display(sum('work'))], [c.laborTotal, display(sum('labor'))], [c.materialsTotal, display(sum('materials'))], [c.contractorMaterials, display(sum('materials', true))], [c.transportTotal, display(sum('transport'))], [c.otherTotal, display(sum('other'))], [c.draft, display(draft)]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div><p>{c.note}</p></section>
    <section className="calculator-summary profit-summary"><span className="section-kicker">03</span><h3>{c.expectedProfit}</h3><div className="calculator-summary-grid">{[[c.contractPrice, display(price)], [c.draft, display(draft)], [c.expectedProfit, display(profit)], [c.expectedMargin, profit === null || price === null ? c.empty : margin(profit, price) ?? c.marginUnavailable], [c.actual, c.empty], [c.payments, c.empty], [c.confirmedProfit, c.empty]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></section>
  </section>
}

const importCopy = {
  ua: { importAction: 'ІМПОРТУВАТИ STAVBU', importUnavailable: 'Імпорт поки недоступний: збереження об’єктів ще не реалізовано.', importSelect: 'Оберіть файл та аркуш, щоб перевірити дані.', importFix: 'Перед майбутнім імпортом виправте дані у файлі та перевірте позначені рядки:', importRows: 'Рядків для перевірки', sourceSheet: 'Аркуш джерела', candidates: 'Можливі роботи', reviewCount: 'Рядків на перевірку', readiness: 'Стан імпорту', needsReview: 'Потребує перевірки', previewOnly: 'Лише перегляд — імпорт недоступний', workItems: 'МОЖЛИВІ РОБОТИ', reviewTitle: 'ПОТРЕБУЄ ПЕРЕВІРКИ', otherRows: 'Інші рядки джерела', sourceValues: 'ЗНАЧЕННЯ З ДЖЕРЕЛА', noWork: 'Робіт не знайдено.', noReview: 'Рядків для перевірки немає.', sourceOnly: 'Суми наведено з джерела; підсумкові рядки не додаються до позицій.', title: 'Перегляд імпорту XLSX', intro: 'Файл читається локально. Це лише перегляд: об’єкти не створюються і дані не зберігаються.', file: 'Оберіть файл XLSX', sheet: 'Оберіть аркуш', choose: 'Оберіть аркуш для перегляду', error: 'Не вдалося прочитати XLSX. Перевірте формат і розмір файлу (до 10 МБ).', project: 'Назва проєкту / аркуша', estimate: 'Кошторис із джерела', customer: 'Клієнт', contract: 'Договірна ціна з файлу', missing: 'Немає даних', row: 'Рядок Excel', type: 'Тип', description: 'Опис', quantity: 'Кількість', unit: 'Одиниця', price: 'Ціна за одиницю', total: 'Сума з файлу', payer: 'Платник матеріалу', additional: 'Додаткова робота', review: 'Зауваження', none: 'Немає рядків для перегляду.', disclaimer: 'Значення з формул можуть бути застарілими або відсутніми. Перевірте оригінал; кошторис не є доходом чи оплатою. Рядки підсумків не додаються до позицій.', unsupported: 'Формат аркуша не розпізнано або шаблон v1 неповний.', duplicateMetadata: 'Повторний ключ метаданих.', missingProject: 'Не вказано назву проєкту.', missingCustomer: 'Не вказано клієнта.', currency: 'Вкажіть валюту CZK.', invalidMetadata: 'Некоректна сума в метаданих.', noItems: 'Немає позицій ITEM.', invalidType: 'Невідомий тип рядка.', invalidKind: 'Вкажіть WORK або MATERIAL.', missingDescription: 'Відсутній опис.', missingValues: 'Перевірте кількість, одиницю та ціну.', invalidPayer: 'Перевірте платника матеріалу.', additionalIssue: 'Вкажіть YES або NO для додаткової роботи.', invalidTotal: 'Некоректна сума.', mismatch: 'Сума не відповідає кількості та ціні.', ambiguousSubtotal: 'Не вказано групу підсумку.', legacy: 'Історичний формат: класифікація та відсутні дані потребують перевірки.', cached: 'Збережене значення може бути застарілим.', reviewType: 'Тип рядка потребує перевірки.', materialUnknown: 'Значення mat потребує перевірки; платника не визначено.' },
  cz: { importAction: 'IMPORTOVAT STAVBU', importUnavailable: 'Import zatím není dostupný: ukládání staveb ještě není implementováno.', importSelect: 'Pro kontrolu údajů vyberte soubor a list.', importFix: 'Před budoucím importem opravte údaje v souboru a zkontrolujte označené řádky:', importRows: 'Řádků ke kontrole', sourceSheet: 'Zdrojový list', candidates: 'Možné práce', reviewCount: 'Řádky ke kontrole', readiness: 'Stav importu', needsReview: 'Vyžaduje kontrolu', previewOnly: 'Pouze náhled — import není dostupný', workItems: 'MOŽNÉ PRÁCE', reviewTitle: 'VYŽADUJE KONTROLU', otherRows: 'Ostatní zdrojové řádky', sourceValues: 'ZDROJOVÉ HODNOTY', noWork: 'Žádné práce nebyly nalezeny.', noReview: 'Žádné řádky ke kontrole.', sourceOnly: 'Částky jsou ze zdroje; souhrnné řádky se k položkám nepřičítají.', title: 'Náhled importu XLSX', intro: 'Soubor se čte místně. Jde pouze o náhled: stavby se nevytvářejí a údaje se neukládají.', file: 'Vyberte soubor XLSX', sheet: 'Vyberte list', choose: 'Vyberte list pro náhled', error: 'Soubor XLSX nelze načíst. Zkontrolujte formát a velikost (do 10 MB).', project: 'Název projektu / listu', estimate: 'Rozpočet ze zdroje', customer: 'Klient', contract: 'Smluvní cena ze souboru', missing: 'Bez údajů', row: 'Řádek Excelu', type: 'Typ', description: 'Popis', quantity: 'Množství', unit: 'Jednotka', price: 'Cena za jednotku', total: 'Částka ze souboru', payer: 'Plátce materiálu', additional: 'Vícepráce', review: 'Upozornění', none: 'Žádné řádky k náhledu.', disclaimer: 'Hodnoty vzorců mohou být zastaralé nebo chybět. Ověřte originál; rozpočet není výnos ani platba. Souhrnné řádky se nepřičítají k položkám.', unsupported: 'Formát listu nebyl rozpoznán nebo je šablona v1 neúplná.', duplicateMetadata: 'Duplicitní klíč metadat.', missingProject: 'Chybí název projektu.', missingCustomer: 'Chybí klient.', currency: 'Zadejte měnu CZK.', invalidMetadata: 'Neplatná částka v metadatech.', noItems: 'Nejsou žádné položky ITEM.', invalidType: 'Neznámý typ řádku.', invalidKind: 'Zadejte WORK nebo MATERIAL.', missingDescription: 'Chybí popis.', missingValues: 'Zkontrolujte množství, jednotku a cenu.', invalidPayer: 'Zkontrolujte plátce materiálu.', additionalIssue: 'U vícepráce zadejte YES nebo NO.', invalidTotal: 'Neplatná částka.', mismatch: 'Částka neodpovídá množství a ceně.', ambiguousSubtotal: 'Chybí skupina mezisoučtu.', legacy: 'Historický formát: klasifikace a chybějící údaje vyžadují kontrolu.', cached: 'Uložená hodnota může být zastaralá.', reviewType: 'Typ řádku vyžaduje kontrolu.', materialUnknown: 'Hodnota mat vyžaduje kontrolu; plátce nebyl určen.' },
}

function ImportGate({ preview, language }: { preview: ImportPreview | null; language: Language }) {
  const c = importCopy[language]
  const reviewRows = preview?.rows.filter(row => row.issues.length > 0) ?? []
  const issues = [...new Set([...(preview?.issues ?? []), ...reviewRows.flatMap(row => row.issues)])]
  const issue = (key: string) => c[key === 'additional' ? 'additionalIssue' : key as keyof typeof c] ?? key
  return <div className="import-gate"><button type="button" className="new-project-button import-gate-button" disabled aria-describedby="import-gate-explanation">{c.importAction}</button><div id="import-gate-explanation"><p>{c.importUnavailable}</p>{!preview ? <p>{c.importSelect}</p> : (issues.length > 0 || preview.kind !== 'canonical') && <><p>{c.importFix}{reviewRows.length > 0 && <> {c.importRows}: {reviewRows.length}.</>}</p>{issues.length > 0 && <ul>{issues.map(key => <li key={key}>{issue(key)}</li>)}</ul>}</>}</div></div>
}

function ImportPreviewPanel({ language }: { language: Language }) {
  const c = importCopy[language]
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [selected, setSelected] = useState('')
  const [fileError, setFileError] = useState(false)
  const request = useRef(0)
  const preview = selected ? previewSheet(sheets, selected) : null
  const issue = (key: string) => c[key === 'additional' ? 'additionalIssue' : key as keyof typeof c] ?? key
  const source = sheets.find(sheet => sheet.sheet === (preview?.kind === 'canonical' ? 'Items' : selected))
  const kindColumn = source?.data[0]?.findIndex(value => String(value ?? '').trim() === 'item_kind') ?? -1
  const workRows = preview?.rows.filter(row => row.type === 'ITEM' && (preview.kind !== 'canonical' || String(source?.data[row.number - 1]?.[kindColumn] ?? '').trim().toUpperCase() === 'WORK')) ?? []
  const reviewRows = preview?.rows.filter(row => row.issues.length > 0) ?? []
  const otherRows = preview?.rows.filter(row => row.issues.length === 0 && !workRows.includes(row)) ?? []
  const needsReview = !preview || preview.kind !== 'canonical' || preview.issues.length > 0 || reviewRows.length > 0
  const formatAmount = (value: string) => {
    if (!/^-?\d{1,12}(?:[.,]\d{1,2})?$/.test(value)) return value || c.missing
    const number = Number(value.replace(',', '.'))
    return Number.isFinite(number) ? new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', maximumFractionDigits: 2 }).format(number) : value
  }
  const sourceCells = (rowNumber: number) => (source?.data[rowNumber - 1] ?? []).map((value, index) => ({ label: String(source?.data[0]?.[index] ?? '').trim() || String(index + 1), value: value == null ? '' : String(value) })).filter(cell => cell.value !== '')
  async function loadFile(file: File | undefined) {
    const current = ++request.current
    setSheets([]); setSelected(''); setFileError(false)
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 10 * 1024 * 1024 || file.size === 0) { setFileError(true); return }
    try {
      const { default: readXlsxFile } = await import('read-excel-file/universal')
      const data = await readXlsxFile(await file.arrayBuffer())
      if (current === request.current) setSheets(data)
    } catch { if (current === request.current) setFileError(true) }
  }
  return <section className="import-preview"><div className="section-heading"><div><span className="section-kicker">XLSX · PREVIEW</span><h2>{c.title}</h2><p>{c.intro}</p></div></div>
    <div className="import-controls"><label>{c.file}<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => void loadFile(event.target.files?.[0])} /></label>{sheets.length > 0 && <label>{c.sheet}<select value={selected} onChange={event => setSelected(event.target.value)}><option value="">{c.choose}</option>{sheets.map(sheet => <option key={sheet.sheet} value={sheet.sheet}>{sheet.sheet}</option>)}</select></label>}</div>
    {fileError && <p className="import-error" role="alert">{c.error}</p>}
    <ImportGate preview={preview} language={language} />
    {preview && <div className="import-result">
      <div className="import-meta import-summary">{[[c.sourceSheet, selected], [c.estimate, formatAmount(preview.estimate)], [c.candidates, String(workRows.length)], [c.reviewCount, String(reviewRows.length)], [c.readiness, needsReview ? c.needsReview : c.previewOnly]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value || c.missing}</strong></div>)}</div>
      <p className="import-warning">{c.disclaimer}</p>
      {preview.issues.length > 0 && <ul className="import-issues">{preview.issues.map((key, i) => <li key={`${key}-${i}`}>{issue(key)}</li>)}</ul>}
      <section className="import-section"><h3>{c.workItems}</h3>{workRows.length === 0 ? <p>{c.noWork}</p> : <div className="import-table-wrap"><table className="import-table"><thead><tr><th scope="col">{c.description}</th><th scope="col">{c.quantity}</th><th scope="col">{c.unit}</th><th scope="col">{c.price}</th><th scope="col">{c.total}</th></tr></thead><tbody>{workRows.map(row => <tr key={row.number}><td data-label={c.description}><strong>{row.description || c.missing}</strong><small>{c.row} {row.number}</small><details><summary>{c.sourceValues}</summary><dl className="source-values">{sourceCells(row.number).map((cell, i) => <div key={i}><dt>{cell.label}</dt><dd>{cell.value}</dd></div>)}</dl></details></td><td data-label={c.quantity}>{row.quantity || '—'}</td><td data-label={c.unit}>{row.unit || '—'}</td><td data-label={c.price}>{row.price ? formatAmount(row.price) : '—'}</td><td data-label={c.total}>{row.total ? formatAmount(row.total) : '—'}</td></tr>)}</tbody></table></div>}<p className="import-warning">{c.sourceOnly}</p></section>
      <section className="import-section"><h3>{c.reviewTitle}</h3>{reviewRows.length === 0 ? <p>{c.noReview}</p> : <div className="import-rows">{reviewRows.map(row => <article className="import-row" key={row.number}><div className="import-row-heading"><strong>{c.row} {row.number}</strong><span>{row.type}</span></div><p>{row.description || c.missing}</p><ul>{row.issues.map((key, i) => <li key={`${key}-${i}`}>{issue(key)}</li>)}</ul><details><summary>{c.sourceValues}</summary><dl className="source-values">{sourceCells(row.number).map((cell, i) => <div key={i}><dt>{cell.label}</dt><dd>{cell.value}</dd></div>)}</dl></details></article>)}</div>}</section>
      {otherRows.length > 0 && <details className="import-section"><summary>{c.otherRows} ({otherRows.length})</summary><div className="import-rows">{otherRows.map(row => <article className="import-row" key={row.number}><div className="import-row-heading"><strong>{c.row} {row.number}</strong><span>{row.type}</span></div><p>{row.description || c.missing}</p><dl className="source-values">{sourceCells(row.number).map((cell, i) => <div key={i}><dt>{cell.label}</dt><dd>{cell.value}</dd></div>)}</dl></article>)}</div></details>}
    </div>}
  </section>
}

function App() {
  const [language, setLanguage] = useState<Language>('ua')
  const [active, setActive] = useState<Section>('overview')
  const [action, setAction] = useState<number | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [projectsView, setProjectsView] = useState(false)
  const [projectExpanded, setProjectExpanded] = useState(false)
  const [calculatorOpen, setCalculatorOpen] = useState(false)
  const [projectAction, setProjectAction] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const t = copy[language]

  function navigate(section: Section) {
    setActive(section)
    if (section === 'projects') {
      setProjectsView(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setProjectsView(false)
    if (section === 'more') {
      setAction(4)
      document.getElementById('overview')?.scrollIntoView({ behavior: 'smooth' })
    } else {
      requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  return (
    <div className="app-shell" lang={language === 'ua' ? 'uk' : 'cs'}>
      <aside className="sidebar">
        <a className="brand" href="#overview" onClick={() => { setProjectsView(false); setActive('overview') }} aria-label="Renovation OS">
          <span className="brand-mark"><span /> <span /> <span /></span>
          <span className="brand-name">RENOVATION<span>OS</span><small>BUILD WITH CLARITY</small></span>
        </a>
        <div className="sidebar-label">{t.workspace}</div>
        <nav className="navigation" aria-label={t.workspace}>
          {sections.map((section, i) => <button key={section} type="button" className={active === section ? 'nav-item active' : 'nav-item'} onClick={() => navigate(section)}><span className="nav-icon" aria-hidden="true">{icons[i]}</span><span>{t.nav[i]}</span>{active === section && <span className="nav-dot" />}</button>)}
        </nav>
        <div className="sidebar-bottom"><span className="avatar">R</span><span><strong>Renovation OS</strong><small>{t.owner}</small></span><span className="sidebar-dots">···</span></div>
      </aside>

      <main className="main" id="overview">
        <header className="topbar"><span>{t.owner} <span className="topbar-slash">/</span> <strong>{projectsView ? t.nav[1] : t.nav[0]}</strong></span><div className="topbar-right"><span className="preview-label"><span /> PREVIEW</span><div className="languages" aria-label="Language"><button type="button" className={language === 'ua' ? 'selected' : ''} aria-pressed={language === 'ua'} onClick={() => setLanguage('ua')}>UA</button><button type="button" className={language === 'cz' ? 'selected' : ''} aria-pressed={language === 'cz'} onClick={() => setLanguage('cz')}>CZ</button></div></div></header>
        <div className="content" hidden={projectsView}>
          <div className="intro"><div><div className="eyebrow"><span /> {t.preview}</div><h1>{t.title}</h1><p>{t.subtitle}</p></div><div className="intro-symbol" aria-hidden="true"><span>R</span><i /></div></div>
          <div className="section-heading overview-heading"><div><span className="section-kicker">01 / {t.overview}</span><h2>{t.nav[0].charAt(0) + t.nav[0].slice(1).toLowerCase()}</h2></div><p>{t.overviewNote}</p></div>
          <div className="metrics">{t.metrics.map((metric, i) => <article className="metric-card" key={metric}><div className="metric-top"><span>{metric}</span><span className="metric-icon" aria-hidden="true">{['▤', '↗', '♙', '◫'][i]}</span></div><strong className={i > 1 ? 'empty-value' : ''}>{i === 0 ? '01' : i === 1 ? '359 750 Kč' : t.noData}</strong><small><span className={i < 2 ? 'note-dot' : 'note-dot muted'} />{t.metricNotes[i]}</small></article>)}</div>
          <section className="actions-section"><div className="section-heading"><div><span className="section-kicker">02 / ACTIONS</span><h2>{t.actionsTitle}</h2><p>{t.actionsSubtitle}</p></div></div><div className="actions">{t.actions.map((label, i) => <button type="button" key={label} onClick={() => setAction(i)}><span className="action-icon" aria-hidden="true">{['+', '↗', '✓', '↗'][i]}</span><span>{label}</span><span className="action-arrow" aria-hidden="true">↗</span></button>)}</div>{action !== null && <div className="info-panel" role="status"><span className="info-icon" aria-hidden="true">i</span><div><strong>{action === 4 ? t.nav[4] : t.actions[action]}</strong><p>{action === 4 ? t.more : t.actionInfo}</p></div><button type="button" onClick={() => setAction(null)} aria-label={t.close}>×</button></div>}</section>
          <section id="projects" className="projects-section"><div className="section-heading"><div><span className="section-kicker">03 / PROJECTS</span><h2>{t.projectsTitle}</h2><p>{t.projectsSubtitle}</p></div><span className="section-count">{t.allProjects}</span></div><article className="project-card"><div className="project-main"><div className="project-icon" aria-hidden="true">▥</div><div className="project-name"><span className="test-tag">{t.projectType}</span><h3>TEST · Копія аркуша kralupy2</h3><p>Excel · Копія аркуша kralupy2</p></div><div className="project-amount"><span>{t.estimate}</span><strong>359 750 Kč</strong></div><button className="details-button" type="button" aria-expanded={expanded} aria-controls="project-details" onClick={() => setExpanded(!expanded)}>{expanded ? t.hide : t.details}<span aria-hidden="true">{expanded ? '−' : '+'}</span></button></div>{expanded && <div className="project-details" id="project-details"><div><span>{t.source}</span><strong>{t.sourceValue}</strong></div><p>{t.estimateDisclaimer}</p></div>}</article><p className="estimate-note">{t.estimateDisclaimer}</p></section>
          <div className="empty-grid"><section id="shifts" className="empty-card"><div className="empty-heading"><div><span className="section-kicker">04 / SHIFTS</span><h2>{t.shiftsTitle}</h2></div><span className="empty-icon" aria-hidden="true">◷</span></div><div className="empty-content"><strong>{t.shiftsText}</strong><p>{t.shiftsHint}</p></div></section><section id="finance" className="empty-card"><div className="empty-heading"><div><span className="section-kicker">05 / FINANCE</span><h2>{t.financeTitle}</h2></div><span className="empty-icon" aria-hidden="true">◫</span></div><div className="empty-content"><strong>{t.financeText}</strong><p>{t.financeHint}</p></div></section></div>
          <footer><span>RENOVATION OS <b> / </b> {t.footer}</span><span>PREVIEW 01 · TEST</span></footer>
        </div>
        {projectsView && <div className="content projects-view">
          <div className="projects-view-header">
            <div><div className="eyebrow"><span /> PREVIEW 02 · TEST</div><h1>{t.listTitle}</h1><p>{t.listSubtitle}</p></div>
            <button type="button" className="new-project-button" onClick={() => setProjectAction(true)}><span aria-hidden="true">+</span> {t.actions[0]}</button>
          </div>
          {projectAction && <div className="info-panel" role="status"><span className="info-icon" aria-hidden="true">i</span><div><strong>{t.actions[0]}</strong><p>{t.actionInfo}</p></div><button type="button" onClick={() => setProjectAction(false)} aria-label={t.close}>×</button></div>}
          <ImportPreviewPanel language={language} />
          <div className="projects-filters">
            <label>{t.search}<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t.searchPlaceholder} /></label>
            <label>{t.status}<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">{t.allStatuses}</option><option value="unknown">{t.unknownStatus}</option></select></label>
          </div>
          <div className="projects-list-heading"><span className="section-kicker">01 / PROJECTS</span><span className="section-count">{t.allProjects}</span></div>
          {'TEST · Копія аркуша kralupy2'.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) && (status === 'all' || status === 'unknown') ? <article className="project-card list-project-card">
            <div className="list-project-header"><div className="project-icon" aria-hidden="true">▥</div><div className="project-name"><span className="test-tag">{t.projectType}</span><h2>TEST · Копія аркуша kralupy2</h2><p>{t.unknownStatus}</p></div><button className="details-button" type="button" aria-expanded={projectExpanded} aria-controls="list-project-details" onClick={() => { setProjectExpanded(!projectExpanded); if (projectExpanded) setCalculatorOpen(false) }}>{projectExpanded ? t.hide : t.details}<span aria-hidden="true">{projectExpanded ? '−' : '+'}</span></button></div>
            <div className="list-project-metrics"><div><span>{t.historicalEstimate}</span><strong>359 750 Kč</strong></div><div><span>{t.actualCosts}</span><strong>{t.noData}</strong></div><div><span>{t.workers}</span><strong>{t.noData}</strong></div><div><span>{t.profit}</span><strong>{t.noData}</strong></div></div>
            {projectExpanded && <><div className="list-project-details" id="list-project-details"><div><span>{t.source}</span><strong>{t.sourceValue}</strong></div><div><span>{t.historicalEstimate}</span><strong>359 750 Kč</strong></div><div><span>{t.client}</span><strong>{t.noData}</strong></div><div><span>{t.costsPayments}</span><strong>{t.noData}</strong></div></div><div className="calculator-launch"><button type="button" className="new-project-button" aria-expanded={calculatorOpen} onClick={() => setCalculatorOpen(!calculatorOpen)}>{calculatorOpen ? calculatorCopy[language].close : calculatorCopy[language].open}</button></div>{calculatorOpen && <Calculator language={language} />}</>}
          </article> : <div className="projects-no-results" role="status">{t.noResults}</div>}
          <p className="estimate-note">{t.estimateDisclaimer}</p>
          <footer><span>RENOVATION OS <b> / </b> {t.footer}</span><span>PREVIEW 02 · TEST</span></footer>
        </div>}
      </main>
    </div>
  )
}
export default App
