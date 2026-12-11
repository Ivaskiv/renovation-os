# FIX-OBJECT-FIELDS-01: «Відомості про об'єкт»

Гілка: `claude/project-thread-hkc86v` (від `main` e3618c0). Без міграцій, без змін у Supabase, без нових викликів AI.

## Фаза 1. Підтвердження

**Компонент.** На вкладці `#projects?project=…&tab=estimate` рендериться `ObjectScreen` → `BriefCard` (`src/features/objectScreen/ObjectScreen.tsx`, до змін рядки 262–279). `OrderDetails` у `ProjectsPanel.tsx` рендериться лише в інших робочих видах (не `estimate`), на цьому екрані його немає.

**Текст про ORDER-02A** (до змін): константа `BLOCKED.brief = 'Редагування цих полів чекає на ORDER-02A.'` (рядок 23) і вивід `<div className="msg">{BLOCKED.brief} {BLOCKED.identity}</div>` під формою (рядок 276).

**Доказ (Playwright, Chromium, чистий профіль, 1280 px, до змін):**

| Перевірка | Результат |
|---|---|
| `document.elementFromPoint` у центрі Email | `input#f-email` (нічого не перекриває) |
| `activeElement` після кліку | `f-email` (фокус є) |
| `type('vira@example.com')` → значення | `""` (введення ігнорується) |
| атрибути | `readOnly=true`, `aria-readonly=true`, `disabled=false`, `type=email`, `cursor: text`, білий фон |
| `selectionStart` | `null` (особливість `type="email"` у Chromium) |
| DOM-вузол до/після | той самий (перемонтування немає) |
| `keydown` з `preventDefault` | жодного |
| Клієнт, Телефон, Адреса | теж `readOnly=true` |

Висновок: поля заблоковані свідомо (`readOnly` у спільному хелпері `field()`), але виглядають активними: білий фон, текстовий курсор, приклад-placeholder, пояснення внизу. Це UX-проблема, не баг вводу.

**Шлях запису в БД.** Міграція `20261125141638_project_brief_persistence` застосована в dev-проєкті (перевірено списком міграцій, лише читання). Вона створює RPC `public.save_project_brief(p_tenant_id, p_project_id, p_expected_revision, p_brief)`: security definer, перевірка `tenant_members.role = 'OWNER'`, optimistic `brief_revision`, конфлікт `40001`, `grant execute … to authenticated`. Цим самим RPC уже зберігає старий `OrderDetails`.

### Таблиця полів

| Поле | Стан до | Що блокувало | Шлях запису зараз | Стан після | Для повного розблокування |
|---|---|---|---|---|---|
| Клієнт | readOnly | `readOnly` + немає onChange | **немає** (`projects.customer_name` змінює лише імпорт/створення) | тільки перегляд (замок, приглушений, readOnly, підказка при фокусі) | ORDER-02A |
| Назва (шапка) | readOnly | `readOnly` | **немає** | без змін, readOnly | ORDER-02A |
| Телефон | readOnly | `readOnly` + немає onChange | є: `save_project_brief` → `customer_contact` | редагується, «Зберегти» | — |
| Email | readOnly | те саме | є: `customer_contact` (одна колонка з телефоном) | редагується, `type=text inputMode=email`, перевірка формату на blur і перед збереженням | ORDER-02A: окремі колонки phone/email |
| Адреса | readOnly | те саме | є: `project_address` | редагується | — |
| Площа, м² | readOnly | те саме | є: `measurements.area_m2` (решта `measurements`, зокрема калькулятор кімнат, зберігається як була) | редагується | правило за станом (ORDER-02A §3) |
| Кімнати / зони | readOnly | те саме | є: `measurements.rooms` | редагується | те саме |
| Закупівля | disabled | `disabled` на кнопках | є: `material_purchasing_responsibility` | редагується (`we`/`customer`) | те саме |
| Доставка | disabled | те саме | є: `delivery_responsibility` | редагується (`we`/`customer`/`supplier`) | те саме |
| Початок | readOnly | `readOnly` | є: `requested_start_date` | редагується | — |
| Завершення | readOnly | `readOnly` | є: `requested_end_date` (RPC відхиляє кінець раніше початку) | редагується | — |
| Бюджет | readOnly | `readOnly` | є: `customer_budget` | редагується, якщо валюта порожня або CZK; інакше тільки перегляд із причиною | — |

Working estimate (`save_project_working_estimate`) жодне з цих полів не зберігає, тому його не використано.

## Фаза 2. Що змінено

- `src/features/objectScreen/ObjectScreen.tsx`
  - `BriefInput`: окремий компонент на рівні модуля (не функція в тілі рендера). Без `onChange` це поле «тільки перегляд»: `readOnly` (текст можна виділити й скопіювати), `aria-readonly="true"`, значок 🔒, клас `ro`, `aria-describedby` на підказку, яка з'являється при фокусі. Порожнє значення показує «не вказано».
  - `BriefCard`: пояснення над формою (`data-testid="brief-viewonly"`); старе пояснення під формою прибрано; Телефон/Email/Адреса/Площа/Кімнати/Закупівля/Доставка/Дати/Бюджет редагуються; стан «надіслано» (`briefLocked`) робить усі поля `disabled` з видимою плашкою 🔒; кнопка біля заголовка показує «Переглянути», коли редагування недоступне.
  - Збереження: кнопка «Зберегти» в шапці зберігає кошторис, потім відомості (`saveBriefDraft`); стан шапки й діалог виходу враховують обидва; конфлікт, помилка, невалідні дані показуються окремими повідомленнями; вихід без збереження скидає й чернетку відомостей.
  - `BRIEF_COPY`: тексти UA, ключі CZ з `// TODO CZ` (поки показується UA).
- `src/features/objectScreen/objectScreen.css`: стилі `.ro`, `.ro-tip`, `.brief-viewonly`.
- `src/domain/objectScreenAdapter.ts`: `LoadedBrief`, `BriefDraft`, `briefDraftOf`, `applyBriefDraft`, `joinContact` (незмінена пара телефон/email зберігає текст колонки дослівно), `briefLocked`.
- `src/domain/email.ts`: `normalizeEmail`, `isValidEmail`.
- `src/features/projects/ProjectsPanel.tsx`: `readProjectBrief` повертає ревізію й поля, яких картка не показує (`project_type`, `work_description`, `measurements`); новий `saveObjectBrief` викликає наявний `save_project_brief` з тією ж валідацією `briefSnapshot`, що й `OrderDetails`.
- Тести: `tests/fixObjectFields01.browser.test.mjs`, `tests/objectBriefEmail.test.mjs`, мок `save_project_brief` у `tests/fixtures/object-parity01.tsx` (тестові дані). Скрипт `npm run test:object-fields`.

Скриншоти: `docs/audit/screens/fix-object-fields-01/brief_{1280|390}_{light|dark}_{email|customer_focus}.png`.

## Чого не робилось

- ORDER-02A не застосовано: лише документ `docs/design/ORDER-02A.md`.
- Клієнт і назва лишаються тільки для перегляду: шляху запису немає.
- Стан «кошторис надіслано» в базі не існує (`projects.state` лише DRAFT), тож блокування перевірено юніт-тестом `briefLocked`, а не в браузері.
- CZ-тексти не перекладено (TODO).
- Зворотне введення в `docs/preview/object_screen.html` (там `type="email"` + повне перемальовування: `vira@example.com` стає `moc.elpmaxe@ariv`) не виправлено: FIX-EMAIL-INPUT-01 для цієї форми скасовано. Виправлення однорядкове (`type="text" inputmode="email"`).
- Старий `OrderDetails` (інші робочі види) показує закупівлю й доставку сирим текстом: після збереження з нового екрана там буде `we` / `customer` / `supplier`.
