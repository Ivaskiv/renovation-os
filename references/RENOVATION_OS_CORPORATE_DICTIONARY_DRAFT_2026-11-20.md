# RENOVATION OS — корпоративний словник CZ → UA

> **Статус: DRAFT / SOURCE REFERENCE.** Дані витягнуто з Excel; **не затверджено власником**, не завантажено в Cloud і не використовується як live-словник застосунку.

## Контракт та походження

- Джерело: `Prace  (1).xlsx`; SHA-256: `315ba36e8c490cf421855b31d7f398c0c60a1f7702e59b570233e81b5fa0888d`.
- Номенклатура: аркуш `списки`, діапазон `I2:N82` (81 позиція); одиниці: `A2:B17` (16).
- Кандидати назв робіт: `FANDA SVITINSKYJ`, `kralupy2`, `fasada Cakovice` (83 унікальних формулювань **у межах кожного аркуша**).
- `Poznámka` із Excel зберігається як **українська примітка**, але не вважається перевіреним перекладом чеської назви.
- Чеські назви, включно з орфографією джерела, не виправлялися автоматично.
- Категорії, матеріали, роботи й спеціалізації — **різні сутності**. Дев’ять категорій матеріалів не перетворюємо автоматично на спеціалізації робітників.
- Цей `.md` — людський довідник / контекст для рев’ю. Для React потрібні структуровані записи з tenant-scoped Supabase. JSON додається як переносний DRAFT-набір.

## Процес затвердження власником

1. Імпорт Excel → всі нові записи **DRAFT**, збереження незмінного оригіналу й source code.
2. Власник звіряє чеську назву, українську відповідність, тип (`material` / `work` / `specialization`) та одиницю виміру.
3. Лише авторизований OWNER затверджує / редагує через канонічний RPC. Повторний імпорт не перезаписує APPROVED.
4. Кошторис і табель вибирають лише APPROVED-номенклатуру, зберігаючи вихідний запис у документах для аудиту.
5. Принцип «одне джерело правди»: `.md` не змінює БД, фінансові ставки чи підтвердження власника.

## 1. Одиниці виміру — 16 із Excel

| Код із Excel | Опис CZ — UA | Джерело |
| --- | --- | --- |
| `bal.` | balení (bal.) — упаковки | `списки!A2:B2` |
| `p.m.` | běžné metry (bm / p.m.) — погонні метри | `списки!A3:B3` |
| `dny` | dny (dny) — дні | `списки!A4:B4` |
| `hod.` | hodiny (hod.) — години | `списки!A5:B5` |
| `kg` | kilogramy (kg) — кілограми | `списки!A6:B6` |
| `ks` | kusy (ks) — штуки | `списки!A7:B7` |
| `l` | litry (l) — літри | `списки!A8:B8` |
| `m` | metry (m) — метри | `списки!A9:B9` |
| `m²` | metry čtvereční (m²) — квадратні метри | `списки!A10:B10` |
| `m³` | metry krychlové (m³) — кубічні метри | `списки!A11:B11` |
| `místnosti` | místnost (místnosti) — приміщення | `списки!A12:B12` |
| `pytel` | pytel (pytel) — мішок | `списки!A13:B13` |
| `sada/y` | sady (sada / sady) — комплекти | `списки!A14:B14` |
| `set` | set (set) — набір | `списки!A15:B15` |
| `tuba` | tuba (tuba) — туба | `списки!A16:B16` |
| `úkon` | úkon — робоча операція / виконана дія | `списки!A17:B17` |

## 2. Категорії матеріалів — 9 із Excel

| Чеська категорія | Український підпис у джерелі | Позицій | Статус |
| --- | --- | ---: | --- |
| Příčky | Перегородки | 28 | DRAFT |
| Strop | Стеля | 17 | DRAFT |
| Dlažby | Плитка | 10 | DRAFT |
| Elektrika | Електрика | 6 | DRAFT |
| Voda | Водопровід | 5 | DRAFT |
| Sanitár | Сантехніка | 4 | DRAFT |
| Dveře | Двері | 3 | DRAFT |
| Přípravné práce | Підготовчі роботи | 4 | DRAFT |
| Malování | Малювання | 4 | DRAFT |

## 3. Матеріали / номенклатура — 81 позиція

Колонка **Примітка UA** точно відображає поле `Poznámka` джерела; це не автоматично затверджений переклад.

### Příčky / Перегородки (28)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-001` | CV profil | 7,5 × 2600mm | ks | Несучий профіль | `списки!I2:N2` |
| `SPISKI-002` | UV profil | 7,5 × 4000mm | ks | Направляючий профіль | `списки!I3:N3` |
| `SPISKI-003` | Páska akustická | 7,5mm | m | Ущільнювальна стрічка | `списки!I4:N4` |
| `SPISKI-004` | Natlukačky hmoždinka | 6/35mm | bal | Дюбелі для кріплення | `списки!I5:N5` |
| `SPISKI-005` | Šrouby na SDK | 25mm | bal | Короткі шурупи | `списки!I6:N6` |
| `SPISKI-006` | Šrouby na SDK | 35mm | bal | Довгі шурупи | `списки!I7:N7` |
| `SPISKI-007` | SDK bílé desky | 2000×1250×12,5mm | ks | Гіпсокартон білий | `списки!I8:N8` |
| `SPISKI-008` | SDK zelený | — | ks | Вологостійкий ГКЛ | `списки!I9:N9` |
| `SPISKI-009` | OSB deska | 4PD-22×2500×675mm | ks | Конструкційна плита | `списки!I10:N10` |
| `SPISKI-010` | Tmel Uniflot | 5kg | pytel | Базова шпаклівка | `списки!I11:N11` |
| `SPISKI-011` | Finální tmel | — | pytel | Фінішна шпаклівка | `списки!I12:N12` |
| `SPISKI-012` | Skelná páska | solid | m | Армуюча стрічка | `списки!I13:N13` |
| `SPISKI-013` | Samolepící páska | — | m | Самоклеюча стрічка | `списки!I14:N14` |
| `SPISKI-014` | Vata | 60mm | m² | Теплоізоляція | `списки!I15:N15` |
| `SPISKI-015` | Futra na dveře | — | set | Дверна коробка | `списки!I16:N16` |
| `SPISKI-016` | Ytong | 100mm | ks | Газобетонний блок | `списки!I17:N17` |
| `SPISKI-017` | Lepidlo klasické na zdění | — | pytel | Клей для кладки | `списки!I18:N18` |
| `SPISKI-018` | Překlad | — | ks | Перемичка | `списки!I19:N19` |
| `SPISKI-019` | Šterkování lepidlo | — | pytel | Клей для штукатурки | `списки!I20:N20` |
| `SPISKI-020` | Perlinka | — | ks | Штукатурна сітка | `списки!I21:N21` |
| `SPISKI-021` | Penetrace | — | l | Грунтовка | `списки!I22:N22` |
| `SPISKI-022` | Štuk | — | pytel | Штукатурка | `списки!I23:N23` |
| `SPISKI-023` | Barva | — | l | Фарба | `списки!I24:N24` |
| `SPISKI-024` | Pěna montážní | — | ks | Монтажна піна | `списки!I25:N25` |
| `SPISKI-025` | Rastr na příčky | — | m | Металевий каркас | `списки!I26:N26` |
| `SPISKI-026` | Izolace příčky | — | m² | Ізоляція перегородки | `списки!I27:N27` |
| `SPISKI-027` | Dřevěná konstrukce | — | m | Дерев'яна конструкція | `списки!I28:N28` |
| `SPISKI-028` | Akryl | — | tuba | Акриловий герметик | `списки!I29:N29` |

### Strop / Стеля (17)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-029` | UV profil | — | ks | Направляючий профіль | `списки!I30:N30` |
| `SPISKI-030` | CD profil | — | ks | Стельовий профіль | `списки!I31:N31` |
| `SPISKI-031` | Páska akustická | 2,5-3mm | m | Ущільнювальна стрічка | `списки!I32:N32` |
| `SPISKI-032` | Šrouby | 2,5mm | bal | Шурупи малі | `списки!I33:N33` |
| `SPISKI-033` | Natlukačky hmoždinka | 6/35mm | bal | Дюбелі для кріплення | `списки!I34:N34` |
| `SPISKI-034` | Rovný závěs | — | ks | Прямий підвіс | `списки!I35:N35` |
| `SPISKI-035` | Křížová spojka | — | ks | Хрестоподібний з'єднувач | `списки!I36:N36` |
| `SPISKI-036` | SDK zelený | — | ks | Вологостійкий ГКЛ | `списки!I37:N37` |
| `SPISKI-037` | SDK bílé desky | 2000×1250×12,5mm | ks | Білий гіпсокартон | `списки!I38:N38` |
| `SPISKI-038` | Tmel Uniflot | 5kg | pytel | Базова шпаклівка | `списки!I39:N39` |
| `SPISKI-039` | Tmel finální | — | pytel | Фінішна шпаклівка | `списки!I40:N40` |
| `SPISKI-040` | Broušení mřížky | — | ks | Шліфувальна сітка | `списки!I41:N41` |
| `SPISKI-041` | Rastr | — | m² | Металевий каркас | `списки!I42:N42` |
| `SPISKI-042` | Světidla | — | ks | Світильники | `списки!I43:N43` |
| `SPISKI-043` | Akryl | — | tuba | Акриловий герметик | `списки!I44:N44` |
| `SPISKI-044` | Penetrace | — | l | Грунтовка | `списки!I45:N45` |
| `SPISKI-045` | Barva | — | l | Фарба | `списки!I46:N46` |

### Dlažby / Плитка (10)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-046` | Dlažba | — | m² | Напольна плитка | `списки!I47:N47` |
| `SPISKI-047` | Obklady | — | m² | Настінна плитка | `списки!I48:N48` |
| `SPISKI-048` | Lepidlo na dlažbu | — | pytel | Клей для плитки | `списки!I49:N49` |
| `SPISKI-049` | Spárovací hmota | — | pytel | Затирка для швів | `списки!I50:N50` |
| `SPISKI-050` | Hydroizolace | — | m² | Гідроізоляція | `списки!I51:N51` |
| `SPISKI-051` | Nivelační hmota | — | pytel | Нівелювальна суміш | `списки!I52:N52` |
| `SPISKI-052` | Penetrace podlahy | — | l | Грунтовка для підлоги | `списки!I53:N53` |
| `SPISKI-053` | Rohový profil | kamenický | p.m. | Кутовий профіль | `списки!I54:N54` |
| `SPISKI-054` | Silikon | — | tuba | Силіконовий герметик | `списки!I55:N55` |
| `SPISKI-055` | Kamenický roh | — | m | Кам'яний кут | `списки!I56:N56` |

### Elektrika / Електрика (6)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-056` | Kabely | — | m | Електричні кабелі | `списки!I57:N57` |
| `SPISKI-057` | Elektro krabice | — | ks | Електричні коробки | `списки!I58:N58` |
| `SPISKI-058` | Světidla | — | ks | Світильники | `списки!I59:N59` |
| `SPISKI-059` | Štraby | — | m | Штроби | `списки!I60:N60` |
| `SPISKI-060` | Vypínače | — | ks | Вимикачі | `списки!I61:N61` |
| `SPISKI-061` | Zásuvky | — | ks | Розетки | `списки!I62:N62` |

### Voda / Водопровід (5)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-062` | Plastové trubky | — | m | Пластикові труби | `списки!I63:N63` |
| `SPISKI-063` | Železné trubky | — | m | Залізні труби | `списки!I64:N64` |
| `SPISKI-064` | Geberit | — | set | Система змиву | `списки!I65:N65` |
| `SPISKI-065` | Rozvod trubek | — | hod | Розведення труб | `списки!I66:N66` |
| `SPISKI-066` | Vodovodní systém | — | set | Водопровідна система | `списки!I67:N67` |

### Sanitár / Сантехніка (4)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-067` | Záchod | — | ks | Унітаз | `списки!I68:N68` |
| `SPISKI-068` | Sprchový kout | — | ks | Душова кабіна | `списки!I69:N69` |
| `SPISKI-069` | Umyvadlo | — | ks | Умивальник | `списки!I70:N70` |
| `SPISKI-070` | Pračka připojení | — | set | Підключення пральної машини | `списки!I71:N71` |

### Dveře / Двері (3)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-071` | Dveře | — | ks | Двері | `списки!I72:N72` |
| `SPISKI-072` | Zámky | — | ks | Замки | `списки!I73:N73` |
| `SPISKI-073` | Futra | — | set | Дверна коробка | `списки!I74:N74` |

### Přípravné práce / Підготовчі роботи (4)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-074` | Bourání jádra | — | hod | Знесення ядра | `списки!I75:N75` |
| `SPISKI-075` | Úklid a odvoz odpadu | — | hod | Прибирання та вивіз сміття | `списки!I76:N76` |
| `SPISKI-076` | Dovoz materiálu | — | hod | Доставка матеріалів | `списки!I77:N77` |
| `SPISKI-077` | Výnos materiálu | — | hod | Винесення матеріалів | `списки!I78:N78` |

### Malování / Малювання (4)

| Код | Назва CZ — оригінал | Специфікація | Одиниця | Примітка UA | Excel-рядок |
| --- | --- | --- | --- | --- | --- |
| `SPISKI-078` | Penetrace | — | l | Грунтовка | `списки!I79:N79` |
| `SPISKI-079` | Barva | — | l | Фарба | `списки!I80:N80` |
| `SPISKI-080` | Malování stropu | — | m² | Фарбування стелі | `списки!I81:N81` |
| `SPISKI-081` | Malování příčky | — | m² | Фарбування перегородки | `списки!I82:N82` |

## 4. Кандидати назв робіт зі STAVBY — 83

Дані з колонки `Druh práce` (`B`). У джерелі є друкарські помилки, короткі назви етапів та описання з матеріалами. **Не зливати з перевіреним словником без рев’ю OWNER.**

Коли опис містить «plus material» або «včetně materiálu», це **не доказ**, хто купує чи доставляє матеріали. Рішення OWNER має бути окремим полем.

### FANDA SVITINSKYJ (42)

| Код | Оригінальна назва CZ | Категорія із джерела | Одиниця | Комірка |
| --- | --- | --- | --- | --- |
| `WORK-1-004` | fasada komplet prace plus cokol | práce | m² | `FANDA SVITINSKYJ!B4` |
| `WORK-1-005` | zahazani šlicu | práce | — | `FANDA SVITINSKYJ!B5` |
| `WORK-1-006` | perlinka a lepidlo 1patro | práce | m² | `FANDA SVITINSKYJ!B6` |
| `WORK-1-007` | štuk 1 patro | práce | m² | `FANDA SVITINSKYJ!B7` |
| `WORK-1-008` | strop 1 patro | práce | m² | `FANDA SVITINSKYJ!B8` |
| `WORK-1-009` | podlaha polisteren 1 patro | — | m² | `FANDA SVITINSKYJ!B9` |
| `WORK-1-010` | strop 2 patro | práce | m² | `FANDA SVITINSKYJ!B10` |
| `WORK-1-011` | perlinka a lepidlo 2 patro | — | m² | `FANDA SVITINSKYJ!B11` |
| `WORK-1-012` | štuk 2 patro | — | m² | `FANDA SVITINSKYJ!B12` |
| `WORK-1-013` | podlaha polisteren 2 patro | — | m² | `FANDA SVITINSKYJ!B13` |
| `WORK-1-014` | sklep predstena | — | m² | `FANDA SVITINSKYJ!B14` |
| `WORK-1-015` | sklep betonovani dolu | — | — | `FANDA SVITINSKYJ!B15` |
| `WORK-1-016` | betonovani podesta u šatni plus šalovani | — | — | `FANDA SVITINSKYJ!B16` |
| `WORK-1-017` | penitrace osb | — | m² | `FANDA SVITINSKYJ!B17` |
| `WORK-1-018` | perlinka a štuk po osb deskach | — | m² | `FANDA SVITINSKYJ!B18` |
| `WORK-1-019` | pricka z SDK na podeste šatni | — | — | `FANDA SVITINSKYJ!B19` |
| `WORK-1-020` | vyburani a zazdivka vchod do sklepa a vyzdivka pricky u koupelni | — | — | `FANDA SVITINSKYJ!B20` |
| `WORK-1-021` | nalozeni kontejnera a drobne prace | — | — | `FANDA SVITINSKYJ!B21` |
| `WORK-1-022` | diry pro ventelace u koupelne do fasady | — | ks | `FANDA SVITINSKYJ!B22` |
| `WORK-1-023` | podezdivka po vence na vyšku do SDK | — | — | `FANDA SVITINSKYJ!B23` |
| `WORK-1-024` | podezdivka po hrane schodovoji diry na vyšku betonu | — | — | `FANDA SVITINSKYJ!B24` |
| `WORK-1-030` | perlinka a lepidlo a toceni lepidla ve sklepe | — | m² | `FANDA SVITINSKYJ!B30` |
| `WORK-1-031` | šalovani a betonovani schody do patra | — | — | `FANDA SVITINSKYJ!B31` |
| `WORK-1-032` | dovoz materialu a betonu | — | — | `FANDA SVITINSKYJ!B32` |
| `WORK-1-033` | uprava stropu u sklepe | — | — | `FANDA SVITINSKYJ!B33` |
| `WORK-1-034` | zvetcet diry na okna u sklepe | — | — | `FANDA SVITINSKYJ!B34` |
| `WORK-1-035` | uprava špalety garazove dveze | — | — | `FANDA SVITINSKYJ!B35` |
| `WORK-1-037` | lešeni cerveni neni moji ten chlap chce penize | #REF! | — | `FANDA SVITINSKYJ!B37` |
| `WORK-1-045` | SLAVKO | prace u Fandy Svitinskeho | — | `FANDA SVITINSKYJ!B45` |
| `WORK-1-046` | VOLODYMYR | prace u Fandy Svitinskeho | — | `FANDA SVITINSKYJ!B46` |
| `WORK-1-047` | nakup šcerk | prace u Fandy Svitinskeho | — | `FANDA SVITINSKYJ!B47` |
| `WORK-1-048` | doprava | prace u Fandy Svitinskeho | — | `FANDA SVITINSKYJ!B48` |
| `WORK-1-049` | nakup šcerk pro dlazbu u pana de delal dlazbu | prace u Fandy Svitinskeho | — | `FANDA SVITINSKYJ!B49` |
| `WORK-1-050` | špalety u oken z SDK | prace u Fandy Svitinskeho | — | `FANDA SVITINSKYJ!B50` |
| `WORK-1-051` | dlazba | prace u Fandy Svitinskeho | — | `FANDA SVITINSKYJ!B51` |
| `WORK-1-052` | ucty nakupu pro špalety a trubky a kolena pro ventelace | prace u Fandy Svitinskeho | — | `FANDA SVITINSKYJ!B52` |
| `WORK-1-053` | prace ventelace a usazeni ventelacni tazky | — | — | `FANDA SVITINSKYJ!B53` |
| `WORK-1-056` | šalovani a betonovani nad prickou | prace | — | `FANDA SVITINSKYJ!B56` |
| `WORK-1-057` | šalovani a betonovani kolo kamina strop | prace | — | `FANDA SVITINSKYJ!B57` |
| `WORK-1-058` | nahazani dir kolo kamina | prace | — | `FANDA SVITINSKYJ!B58` |
| `WORK-1-059` | izolace dole sklep | prace | m² | `FANDA SVITINSKYJ!B59` |
| `WORK-1-060` | montař terasy | prace | — | `FANDA SVITINSKYJ!B60` |

### kralupy2 (19)

| Код | Оригінальна назва CZ | Категорія із джерела | Одиниця | Комірка |
| --- | --- | --- | --- | --- |
| `WORK-2-004` | vyzdeni pricek vcetne materialu plus prezdivka kolo trubek | prace | — | `kralupy2!B4` |
| `WORK-2-005` | obbuchani zdi a uklid | prace | — | `kralupy2!B5` |
| `WORK-2-006` | jadrove vertani nebo burani diry pro kanalizace a elektryku a sondy | prace | hod. | `kralupy2!B6` |
| `WORK-2-007` | zvetčet diry na okna | prace | hod. | `kralupy2!B7` |
| `WORK-2-009` | penitcace zdi z nakupem | prace | — | `kralupy2!B9` |
| `WORK-2-010` | nahazani zdi jadrova omitka plus material | — | — | `kralupy2!B10` |
| `WORK-2-011` | perlinka a lepipidlo plus material | — | — | `kralupy2!B11` |
| `WORK-2-012` | štukovani zdi plus material | — | — | `kralupy2!B12` |
| `WORK-2-013` | lepeni polisterenu na strop plus material počitam 2 sm polysteren | — | — | `kralupy2!B13` |
| `WORK-2-014` | perlinka a lepidlo na strop plus material | — | — | `kralupy2!B14` |
| `WORK-2-015` | štukovani stropu plus material | — | — | `kralupy2!B15` |
| `WORK-2-027` | drobne prace | — | — | `kralupy2!B27` |
| `WORK-2-028` | uklid stavby | — | l | `kralupy2!B28` |
| `WORK-2-029` | dovoz  materialu na stavbu a nafta | — | l | `kralupy2!B29` |
| `WORK-2-030` | montaz zasuvni futra a predzdivka z materialem vcetne futr | — | l | `kralupy2!B30` |
| `WORK-2-031` | montaz futer | — | l | `kralupy2!B31` |
| `WORK-2-032` | ventelace u zachoda | — | l | `kralupy2!B32` |
| `WORK-2-033` | malovani bila barva vċetne penitrace a barvy | — | l | `kralupy2!B33` |
| `WORK-2-034` | dlazba a obklady | — | l | `kralupy2!B34` |

### fasada Cakovice (22)

| Код | Оригінальна назва CZ | Категорія із джерела | Одиниця | Комірка |
| --- | --- | --- | --- | --- |
| `WORK-3-016` | 3 etap prace | — | — | `fasada Cakovice!B16` |
| `WORK-3-017` | broušeni fasady pred peniprace | — | — | `fasada Cakovice!B17` |
| `WORK-3-018` | zalepeni parapet | — | — | `fasada Cakovice!B18` |
| `WORK-3-019` | penitrace fasady | — | — | `fasada Cakovice!B19` |
| `WORK-3-020` | natahnuti fasadni barvy | — | — | `fasada Cakovice!B20` |
| `WORK-3-022` | prace na vic | — | — | `fasada Cakovice!B22` |
| `WORK-3-023` | parapety montaz | — | ks | `fasada Cakovice!B23` |
| `WORK-3-024` | uklid za sebou           v cene fasady | — | — | `fasada Cakovice!B24` |
| `WORK-3-025` | odvoz bordelu | — | — | `fasada Cakovice!B25` |
| `WORK-3-027` | komplet | cokol prace | p.m. | `fasada Cakovice!B27` |
| `WORK-3-028` | nalepeni extrudjaku | cokol prace | — | `fasada Cakovice!B28` |
| `WORK-3-029` | mozdinkovani | cokol prace | — | `fasada Cakovice!B29` |
| `WORK-3-030` | natahnuti lepidlem a perlinkou | cokol prace | — | `fasada Cakovice!B30` |
| `WORK-3-031` | sterkovani | cokol prace | — | `fasada Cakovice!B31` |
| `WORK-3-032` | penitrace | cokol prace | — | `fasada Cakovice!B32` |
| `WORK-3-033` | natahnuti marmolitu | cokol prace | — | `fasada Cakovice!B33` |
| `WORK-3-044` | montaz desek | podbiti strechy | — | `fasada Cakovice!B44` |
| `WORK-3-045` | montaz polisterenu | podbiti strechy | — | `fasada Cakovice!B45` |
| `WORK-3-046` | montaz okapni lišty | podbiti strechy | — | `fasada Cakovice!B46` |
| `WORK-3-047` | natahnuti lepidla a perlinky | podbiti strechy | — | `fasada Cakovice!B47` |
| `WORK-3-050` | natahnuti barvy | podbiti strechy | — | `fasada Cakovice!B50` |
| `WORK-3-052` | doprava a dovoz materialu | — | — | `fasada Cakovice!B52` |

## 5. Спеціалізації працівників — окремий реєстр

- За звітом WORKERS-01A в іншому підготовленому імпорті є 20 DRAFT-спеціалізацій, але **цей аркуш `списки` містить матеріали, а не їх затверджений перелік**.
- У цю версію не додано вигаданих спеціалізацій; для фактичних 20 назв потрібна перевірка їхнього конкретного XLSX-джерела або результату WORKERS-01A.
- Міграція `20261120173457_tenant_specialization_approval.sql` за останнім аудитом не застосована; live owner approval ще не підтверджено.

## 6. Правила для застосунку та AI

| Поле | Контракт |
| --- | --- |
| Чеська назва | Оригінал із Excel, без непомітної нормалізації |
| Українська назва | Лише після OWNER-перевірки; до того `null` |
| `status` | `DRAFT` до окремого approve |
| `source_code` | Стабільний код для ідемпотентного імпорту |
| `source` | Файл, аркуш, рядок / комірка |
| `material_supplier` | Власник / замовник / інше — окремий вибір у кошторисі, не в терміні |
| `material_delivery` | Власник / замовник / інше — окремий вибір у кошторисі |
| Ціна матеріалу, ставка зарплати | Не властивості словника; зберігати в канонічних фінансових owner |
| AI-переклад | Лише пропозиція DRAFT, ніколи автоматичне APPROVED |

## 7. Невирішені питання для рев’ю

- `Malování` українською зазначено в Excel як «Малювання»; уточнити термін для будівельних робіт.
- `Dlažby` і «DLAŽBY A OBKLADY» мають різний рівень узагальнення — уточнити canonical category.
- `bal` / `bal.` / `balení` використовуються неоднаково — затвердити єдині unit aliases, не змінюючи джерело.
- Потрібно затвердити переклад самих назв матеріалів, а не автоматично прирівнювати до них короткі примітки.

---

**Підсумок:** 9 категорій, 81 номенклатурна позиція, 16 одиниць виміру, 83 кандидатів назв робіт. Статус усіх позицій: DRAFT / SOURCE REFERENCE.
