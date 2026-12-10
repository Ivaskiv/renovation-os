# OBJECT-PARITY-01: live object screen vs approved preview

Source of truth: `docs/preview/object_screen.html` (commit bafe751, branch `wip/live-object-screen`).
Live screen: `ProjectsPanel` → `ProjectHeader` + `OrderDetails` + `Calculator` (`EstimateWorkspace.tsx`), inside the `Dashboard` shell, route `#projects?project=<id>&tab=estimate`.

## Phase A context (written before any change)

- Git: branch `wip/live-object-screen` = `main` + 2 WIP commits (147b85e, bafe751). Work done on local branch `claude/project-thread-oy69xj` from bafe751. Clean tree at start.
- Baseline checks before any change: `tsc -b` pass, `oxlint` pass (warnings only), `vite build` pass.
  `npm test` without browser env: 142 pass / 21 fail / 84 skip. With browser env
  (`RENOVATION_PLAYWRIGHT`, `RENOVATION_CHROME`): 170 pass / **65 fail** / 12 skip. The suite was already red before this step
  (list kept in the report).
- Existing tests: 112 files in `tests/` (`*.test.mjs` source/domain tests, `*.browser.test.mjs` Playwright tests against `tests/fixtures/*.html` with a mocked Supabase client, 2 `*.integration.*`).
- Working-estimate persistence: table `project_working_estimates (tenant_id, project_id, revision, document jsonb)`
  (migration `20261115141320_project_working_estimate.sql`).
  Reader: `readWorkingEstimate()` in `src/features/estimates/services/estimate.ts` (falls back to `project_source_imports` → `initialEstimate()`).
  Writer: `saveWorkingEstimate()` → RPC `save_project_working_estimate(p_tenant_id, p_project_id, p_expected_revision, p_document)` with optimistic revision.
  Document shape: `WorkingEstimate { version:1, source, contractPrice, rows{work,labor,materials,transport,other}, materialsReview?, costReviews?, costForecast?, taxMode?, customColumns? }`.
- Brief persistence: `projects` columns from `20261125141638_project_brief_persistence.sql`, written by RPC `save_project_brief`. Project name and customer: `projects.name`, `projects.customer_name`; no update path for authenticated users (insert only).
- `analyze-estimate` edge function exists but no client calls it today.
- Money: preview uses integer cents of Kč; one cent of Kč is one haléř, so the integer unit is the same. The domain port keeps integer haléře as JS numbers, as the preview logic does.

## Data contract mapping (live → preview model)

| Preview field | Live source | Status |
|---|---|---|
| groups / rows (name, qty, unit, price) | `rows.work` items; `kind:'section'` rows start a group; imported rows grouped by `source.groupKey`; subtotal/total/note rows never summed | mapped |
| row.mat {amount, payer} | `row.costs.materials` + `row.materialPayer` (contractor→we, client→customer) | mapped |
| row.mat.none («Без матеріалів») | `row.costs.materials = "0"` (explicit zero entered by the owner) | mapped, no new field |
| costs.materials / transport / labor / other rows | `rows.materials` / `rows.transport` / `rows.labor` / `rows.other` (amount = quantity × rate, payer = purchaser) | mapped |
| per-work delivery / labor / other costs, forecast extras (equipment, subcontracting, overhead, reserve) | `row.costs.delivery/labor/other`, `document.costForecast.*` | shown as rows of the matching cost group, so they are never dropped and never double counted |
| costs[k].none («Витрат немає») | none | BLOCKED_DATA_CONTRACT |
| costs.materials row.checked (legacy review decision) | per-row: none. Whole-set confirmation `document.materialsReview` = `materialReviewKey(rows)` is honoured read-only | BLOCKED_DATA_CONTRACT (per-row) |
| price | `document.contractPrice` | mapped |
| target margin | none (live keeps it in component state, lost on reload) | BLOCKED_DATA_CONTRACT |
| version {n, status, sentAt}, approved, started | none (`projects.state` is DRAFT only, `status CHECK = 'DRAFT'`) | BLOCKED_DATA_CONTRACT |
| inv[4] statuses, cost row `paid` | none | BLOCKED_DATA_CONTRACT |
| project.name, project.customer | `projects.name`, `projects.customer_name` (read only, no update RPC) | read only |
| phone / email | `projects.customer_contact` (one text field, split by shape for display) | read only, ORDER-02A |
| address, area, rooms, purchase, delivery, start, end, budget | `project_address`, `measurements.area_m2/rooms`, `material_purchasing_responsibility`, `delivery_responsibility`, `requested_start_date/end_date`, `customer_budget(+currency)` | read only, ORDER-02A |

## Audit table

Baseline = live behaviour at bafe751 before this step. Verdict = after Phase B.

| # | AREA | PREVIEW BEHAVIOR | LIVE BEHAVIOR (baseline) | BASELINE | VERDICT | FIX |
|---|---|---|---|---|---|---|
| 1 | Section order | Header (title, version pill, save pill, Зберегти, ⋯) → rail → next-action bar → Brief, Кошторис, Мої витрати, Договірна ціна та маржа, Фінансовий підсумок, Надіслати замовнику, Почати роботу, Рахунки й гроші; checks panel right | Sticky bar, breadcrumb, H1, ЗАКРИТИ КАЛЬКУЛЯТОР, ВИДАЛИТИ STAVBU, rail, «Зведення», collapsed checks, brief, estimate sheet with summary/costs/price nested inside | DIFF | MATCH | New `ObjectScreen` replaces header+brief+calculator on the estimate tab, same order as preview |
| 2 | Card headings | «Відомості про об'єкт», «Кошторис», «Мої витрати», «Договірна ціна та маржа», «Фінансовий підсумок», «Надіслати замовнику», «Почати роботу», «Рахунки й гроші» | «ВІДОМОСТІ ПРО ОБ’ЄКТ» caps, «Ціна договору та маржа», no send/start/invoice cards | DIFF | MATCH | Copy from preview |
| 3 | Header | «← Об'єкти», editable title, «Кошторис vN · чернетка», «Збережено / Незбережені зміни», «Зберегти», ⋯ menu with «Видалити об'єкт…»; subline «клієнт · адреса» | breadcrumb + H1 + two big buttons | DIFF | MATCH (title read only, see 50) | Header ported; back uses existing route + leave guard |
| 4 | Stage rail | 4 stages Кошторис / Надіслати / Почати роботу / Рахунки, state done/cur/lock, small «N з M перевірок / заблоковано / виконано», scrolls to section | 4 stages, 2 disabled «Недоступно», switches tabs | DIFF | MATCH | Port `readiness().stages`; rail scrolls to section |
| 5 | Next-action bar | One action from `nextAction()`, button goes to field | Text per wizard step, button only for steps 1 and 4 | DIFF | MATCH | Port `nextAction()`; actions needing lifecycle (send/approve/start/invoice) are BLOCKED (rows 40-46) |
| 6 | Checks panel | «Перевірки · N з 7», bar, 3 stage groups, 7 rows with dot, detail, round assistant icon with tooltip and bell dot; collapsible below 1000 px | `<details>` «Перевірки · N із 7», different detail texts, help icons open dialog | DIFF | MATCH | Port `vChecks` + `HELP` |
| 7 | Brief card fields | Клієнт, Телефон, Email, Адреса, Площа, Кімнати / зони, Закупівля, Доставка, Початок, Завершення, Бюджет; info note; «Згорнути / Редагувати» | Different labels (Контакт клієнта, Тип об'єкта, Опис робіт, Валюта…), own save button | DIFF | MATCH (read only) | Preview layout and labels; values from persisted brief, fields disabled with reason «потрібен ORDER-02A» |
| 8 | Brief collapsed summary | «39 м² · 4 зон · матеріали: підрядник · дати · бюджет» | none | MISSING | MATCH | Ported |
| 9 | Dates check | End earlier than start → «Завершення раніше за початок» | validation on save | DIFF | MATCH | Ported |
| 10 | Estimate table | Groups with ▾/▸, inline row inputs (назва, кільк., од. select, ціна, сума, ×), «+ Рядок», «+ Група», header «Робота / Кільк. / Од. / Ціна за од. / Сума» | Spreadsheet with dialogs per cell, «+ КАТЕГОРІЯ», different column order | DIFF | MATCH | Inline rows writing to `rows.work` |
| 11 | Row amount rules | price×qty; «паушально» or (no unit and no qty) = lump; else incomplete «не враховано: немає ціни / кількості»; blank ignored | `rowTotal` requires unit; no lump; incomplete hides total | DIFF | MATCH | `rowAmount()` ported |
| 12 | Total always visible | «Разом за кошторисом» + «не враховано N рядків: …» or «усі рядки враховано» | total hidden when any row incomplete | DIFF | MATCH | `estimateTotals()` |
| 13 | Empty estimate | «Кошторис порожній. Імпортуйте таблицю замовника або почніть вручну.» + «Імпортувати XLSX» + «Почати вручну» | empty table + «+ КАТЕГОРІЯ» | DIFF | MATCH / BLOCKED | «Почати вручну» works; «Імпортувати XLSX» inside a saved project has no import-into-existing path (import creates a project) → disabled with reason. Missing: an import-into-existing-project write path (RPC that replaces `project_working_estimates.document` from a parsed XLSX for a given `project_id`) |
| 14 | Material line under each counted work | «Матеріали під цією роботою», amount, payer select, «Без матеріалів / Змінити», badge (у витратах підрядника / платить замовник, не входить / без матеріалів / уточнити) | materials via dialog per row, payer «Не визначено» | DIFF | MATCH | Writes `costs.materials` + `materialPayer`; «Без матеріалів» writes explicit `0` |
| 15 | Мої витрати groups | 4 groups (Додаткові матеріали, Транспорт підрядника, Праця, Інші витрати), open, count, sum, badge «не вказано» / «витрат немає (підтверджено)», rows name / amount / payer / × | 4 summary lines «—», «Редагувати витрати» button and dialogs | DIFF | MATCH | Ported over `rows.materials/transport/labor/other` |
| 16 | «Витрат немає» confirmation | Empty group can be confirmed as zero; until then forecast incomplete | none | MISSING | BLOCKED_DATA_CONTRACT | Disabled button with reason; missing field `WorkingEstimate.costNone[materials|transport|labor|other]` |
| 17 | Materials duplication note | Blue note «Тут лише додаткові матеріали…» with materials-under-works sum | none | MISSING | MATCH | Ported |
| 18 | Legacy materials rows | Additional-materials rows without confirmation are never summed; yellow note «Не враховано в прогнозі: можливий дубль…» + «Це додаткові матеріали» + «Видалити дубль» | `materialsReview` whole-set key | DIFF | MATCH / BLOCKED_DATA_CONTRACT | Not summed + note + «Видалити дубль» ported. «Це додаткові матеріали» disabled: missing per-row field `rows.materials[].reviewedAsAdditional`. Rows already covered by a matching persisted `materialsReview` key count as confirmed |
| 19 | Empty is never zero | Every counted work needs a materials answer; every cost group needs rows or «немає»; blank amounts are «уточнити» | partly (blank cost = unknown) | DIFF | MATCH | `costForecast()` ported |
| 20 | Costs total line | «Відомо: X · частина, не повний прогноз · Уточнити: N» or «Прогноз витрат підрядника: X» + split; «Платить замовник, не входить» | «Для прогнозу уточніть витрати.» | DIFF | MATCH | Ported |
| 21 | Per-work delivery/labor/other costs and forecast extras (live only) | not in preview | stored in document | — | MATCH | Shown as read-only-name rows of the matching group, amount editable, so existing data is never silently dropped |
| 22 | Paid flag «Сплачено» on cost rows | after start | none | MISSING | BLOCKED_DATA_CONTRACT | Not shown (start is blocked); missing field `rows.<section>[].paid` |
| 23 | Contract price card | price input, «Без ПДВ, ціна кінцева.», «Взяти з кошторису (X)» with undo toast, discount/markup line, budget warning, target 15/20/25/30 | collapsed «Ціна договору та маржа», «РОЗРАХУВАТИ», separate undo button | DIFF | MATCH | Ported; РОЗРАХУВАТИ removed |
| 24 | Target margin | 15/20/25/30 persisted with estimate | session state only | DIFF | BLOCKED_DATA_CONTRACT | Fixed at 25 %, segment disabled with reason; missing field `WorkingEstimate.targetMarginPct` |
| 25 | Margin states | no price → «Вкажіть договірну ціну…»; no costs → «Даних про витрати ще немає… хибні 100 %»; partial → «до X %», known, C_max, room; complete → tiles, meter, ok/warn note | profit/margin only with full forecast | DIFF | MATCH | `marginCalc()` ported |
| 26 | Partial margin «до X %» | upper bound tile and summary | none | MISSING | MATCH | Ported |
| 27 | Financial summary | 7 rows (Разом, Договірна ціна, Прогноз витрат, Прибуток, Маржа, Бюджет замовника, Запас до бюджету) + note | 4 tiles + «+ Додати ПДВ» | DIFF | MATCH | Ported. VAT control is not in the preview: removed from this screen, `taxMode` stays in the document untouched |
| 28 | Contract price vs customer budget | warnings «Ціна вища за бюджет…», «Запас до бюджету = бюджет − ціна» | budget difference only in assistant | DIFF | MATCH | Ported; budget in a currency other than CZK is not compared |
| 29 | Send card | gate list (кошторис, контакт, ціна, прогноз бажано), warnings, «Надіслати кошторис vN», «Не вистачає: …» | none | MISSING | BLOCKED_DATA_CONTRACT | Gate list + warnings ported; send button disabled with reason. Missing: `estimate_versions(status, sent_at)` or equivalent |
| 30 | Sent / approved / rejected states | approve, reject, new version, lock note | none | MISSING | BLOCKED_DATA_CONTRACT | Not shown. Missing: `estimate_versions(number, status ∈ draft/sent/approved/rejected, sent_at, decided_at)` and a lock on `project_working_estimates` for sent versions |
| 31 | Start card | dates, «Почати роботу» gated by approval and dates | none | MISSING | BLOCKED_DATA_CONTRACT | Dates shown; button disabled «Спершу замовник має погодити кошторис.» (approval not persisted). Missing: `estimate_versions.status = approved` (see 29) and `projects.started_at` (plus a `projects.status`/`state` value beyond the current `DRAFT`-only CHECK) |
| 32 | Invoices card before start | «Рахунки відкриються після старту робіт.» | separate invoice tab | DIFF | MATCH | Ported |
| 33 | Invoice schedule 30/25/25/20, last = remainder | table + statuses | none | MISSING | MATCH (domain) / BLOCKED_DATA_CONTRACT (UI after start) | `invoiceSchedule()` ported and tested; statuses need `invoices(status)` |
| 34 | Cash position | received / issued / draft / paid costs / to pay / balance | none | MISSING | MATCH (domain) / BLOCKED_DATA_CONTRACT (UI) | `cashPosition()` ported and tested |
| 35 | Leave with unsaved changes | dialog Залишитись / Зберегти і вийти / Вийти без збереження | dialog Залишитися / Не зберігати / Зберегти | DIFF | MATCH | Preview copy; leave guard reused |
| 36 | Delete object | ⋯ → «Видалити об'єкт…», confirm by typing the name, «Видалити назавжди» | red «ВИДАЛИТИ STAVBU» button | DIFF | MATCH | Menu + typed confirmation call existing `deleteProject` |
| 37 | Toasts | save, undo row/cost/price | save toast | DIFF | MATCH | Undo toasts for row delete, cost delete, take price |
| 38 | Assistant launcher with bell | one launcher bottom-right, bell with count of `assistantNotes()` | `ai-launcher` without bell, global | DIFF | MATCH | Object screen launcher with bell; global launcher hidden on this screen only |
| 39 | Bell dots on check icons | dot when a note targets that check | none | MISSING | MATCH | Ported |
| 40 | Assistant drawer | one drawer: notes, chat with chips, tours, owner brief, 7 checks, UA/CZ, privacy line | dialog «AI-аналіз ще не підключено», financial lines | DIFF | MATCH | Ported deterministic drawer |
| 41 | Per-check help | «Що це / Що ввести / Де натиснути / Що видно з ваших даних / Що далі» UA/CZ | long paragraph per step | DIFF | MATCH | `HELP` + `facts()` ported |
| 42 | Owner analysis «Аналіз для рішення» | from SAVED version; dirty warning | analysis request from saved revision | DIFF | MATCH | `ownerBrief()` over the saved document |
| 43 | Chat | deterministic intents over screen numbers; unknown → «Не знайшов…» + support | none | MISSING | MATCH | `chatReply()` ported. «Передати питання підтримці» has no support channel → disabled with reason |
| 44 | FAQ | 23 entries, scored match | none | MISSING | MATCH | Ported verbatim |
| 45 | Portfolio search in chat | other stavbas: unpaid, low margin, works search | none | MISSING | BLOCKED_DATA_CONTRACT | No tenant-scoped read path that returns other projects' estimate rows, invoices and payments (missing: a tenant-scoped portfolio query over `project_working_estimates` + an `invoices(project_id, status, amount)` table). Chips «Які ставби не оплачено?» and «Де є плитка?» left out; search runs only over the current real object |
| 46 | Guided tours | 5 tours, spotlight + popover, Далі / Назад / Закрити, Esc | none | MISSING | MATCH | Ported |
| 47 | Assistant context privacy | ids, check status, aggregates; no names, contacts, payment data | analysis request carries row names | DIFF | MATCH | `assistantContext()` ported; no model call is made |
| 48 | «RENOVATION AI» naming, РОЗРАХУВАТИ, ЗАПОВНИТИ ПРИКЛАД, ЗАКРИТИ КАЛЬКУЛЯТОР, duplicate analysis blocks, dead buttons | absent | present | DIFF | MATCH | Removed from the object screen |
| 49 | Dark theme tokens | `:root` + `prefers-color-scheme: dark` + `[data-theme=dark]` | glass theme | DIFF | MATCH (inside screen) | Tokens scoped to `.object-screen` |
| 50 | Editable title and customer | title input in header, customer input in brief | read only | DIFF | BLOCKED_DATA_CONTRACT | No update path for `projects.name` / `projects.customer_name` (missing: an RPC such as `update_project_identity(p_tenant_id, p_project_id, p_name, p_customer_name)`; the columns exist, only the write path is missing); shown read only with reason |
| 51 | Responsive 1280 / 768 / 390 | grid 1fr + 300 px aside ≥1000 px; table stacks ≤760 px; rail 2 columns ≤620 px | different layout | DIFF | MATCH | Preview CSS ported |
| 52 | Keyboard focus and Esc | `:focus-visible` 2 px accent; Esc closes tour → dialog → drawer → menu | partial | DIFF | MATCH | Ported |
| 53 | App shell (sidebar, top bar) | standalone page | Dashboard shell around the screen | — | NOT_FOR_PRODUCTION | Shell is other screens' navigation; out of scope («do not touch routing or other screens») |
| 54 | Dev panel, «Для Codex» switch, scenario switcher (Демо: порожній об'єкт / тестові дані), demo portfolio objects, demo toasts | present | — | — | NOT_FOR_PRODUCTION | Not ported |
| 55 | ROWS review decisions (FANDA-UI-04A) | «Рішення … не зберігаються» limit note | same | — | BLOCKED_DATA_CONTRACT | Kept blocked; note shown in help for check 2. Missing: per-row decision field on imported rows (for example `rows.work[].reviewDecision`), owned by FANDA-UI-04A |

## Phase B result

Verdict counts (55 rows): **MATCH 40**, **MATCH with a BLOCKED part 4** (rows 13, 18, 33, 34), **BLOCKED_DATA_CONTRACT 9** (rows 16, 22, 24, 29, 30, 31, 45, 50, 55), **NOT_FOR_PRODUCTION 2** (rows 53, 54). DIFF 0, MISSING 0.

What changed:
- `src/domain/objectScreen.ts`: one pure module with the preview domain (rowAmount, estimateTotals, matOf, costForecast, marginCalc, invoiceSchedule, cashPosition, readiness, nextAction, assistantNotes, ownerBrief, faq/tour/chat answers). No money logic in components.
- `src/domain/objectScreenText.ts`: preview copy (help, FAQ, tours, stop list) verbatim.
- `src/domain/objectScreenAdapter.ts`: maps the persisted `WorkingEstimate` + brief to the preview model and back; every edit goes through the existing `saveWorkingEstimate` RPC with optimistic revision.
- `src/features/objectScreen/ObjectScreen.tsx` + `objectScreen.css`: the screen, preview CSS scoped to `.object-screen`, viewport breakpoints turned into container queries so the screen behaves the same inside the app shell.
- `ProjectsPanel.tsx`: the estimate tab renders `ObjectScreen`; brief read reuses the existing brief parser; delete reuses the existing guarded delete. `Dashboard.tsx`: the global assistant launcher is hidden on the object screen, so there is one launcher with a bell and one drawer.
- Removed from the object screen: РОЗРАХУВАТИ, ЗАКРИТИ/ВІДКРИТИ КАЛЬКУЛЯТОР, duplicate analysis blocks, «RENOVATION AI» naming, the separate checks column and sticky bar. Old components stay in the repo for the other tabs (invoice, overview, schedule, risks), which this step does not touch.
- Assistant: deterministic answers from the preview only. `analyze-estimate` is not called (the preview has no button for it, so nothing was wired). Assistant context carries no names, contacts or payment data (`assistantContext()` is tested).

## Retired tests

13 browser tests asserted the replaced UI (`.object-stage-rail`, `.estimate-financial-settings`, «Розгорнути всі», forecast modal, tax-mode controls, «ЗАКРИТИ КАЛЬКУЛЯТОР», `.fanda-project-header`, `.owner-preparation`). They are kept in place with `skip: 'Retired by OBJECT-PARITY-01 …'`, not deleted, so they can be restored or rewritten:
estimateCostsTableUx01, projectScreenCleanup01, financialHintDismiss (first test only), costForecastUi01, workCostForecast01, projectWorkspaceLayout01, objectUiAi02, estimateCost01, fandaHeader04, objectOverview01, estimateDph01 (tax-mode guard test only), estimateSaveUx09, financialRowPayer01.
Their still-valid guarantees moved to `tests/objectScreenLive01.browser.test.mjs` (leave guard on back, browser back and sign-out with stay / save / discard, save error and 40001 conflict keep edits, one launcher, no РОЗРАХУВАТИ / RENOVATION AI, no horizontal scroll at 1440 and 390, material payer saved in `materialPayer`, typed-name delete gate, Esc closes drawer and dialog).
Updated, not retired: `stavbaActions.test.mjs` (delete guard regex follows the refactor to `runProjectDelete`), `status01.browser.test.mjs` (delete in ⋯ menu, back link instead of breadcrumb).
Not ported to the new screen (feature removed from this screen, data untouched): VAT / tax-mode switch (`taxMode`), the forecast modal.

## Screenshots

`docs/audit/screens/{preview|live}_{1280|768|390}_{light|dark}.png`, plus `live_1280_drawer.png`, `live_1280_tour.png`. Live is the real `Dashboard` with a mocked client holding the preview's sample object (`tests/fixtures/object-parity01.html`).

Checks: no horizontal scroll at 1280, 768, 390 in light and dark, preview and live. Focus ring 3px solid on keyboard focus. Esc closes the drawer and the tour. Totals equal the preview: estimate 162 105 Kč, forecast 67 200 Kč (partial), client-paid 24 000 Kč, budget headroom 187 895 Kč.

Visible differences, live vs preview:
1. App shell: sidebar, top bar with company and UA/CZ, and at 390 a green mobile header. Out of scope (row 53).
2. In dark mode the shell around the screen stays light; the screen itself is dark.
3. Main column is narrower at 1280 (about 650 px instead of 860 px) because of the sidebar. The estimate name column gets narrow (about 60 px). The preview does the same at a 1030 px viewport (measured 82 px), so this is the preview layout at that width, not a new defect.
4. Brief fields, the purchase/delivery segments, the target-margin segment and the «Це додаткові матеріали» buttons are disabled with a short reason line (BLOCKED rows 7, 18, 24, 50).
5. Dates in the brief are read-only text, so there is no date-picker icon.
6. No «Для Codex» switch (NOT_FOR_PRODUCTION).
7. Card copy is Ukrainian only, as in the preview; switching the app to CZ changes the shell and the assistant hint language, not the cards.
