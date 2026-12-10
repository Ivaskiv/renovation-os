# RENOVATION OS — CREW / TIMESHEETS / PAYROLL / WORKER MINI APP

**Status:** Product contract for implementation; not evidence of production readiness.  
**Source baseline:** `localhost:5174/#/shifts` screenshots dated 20.11.2026; worker HTML demo; WORKERS-01 Codex audit reporting absent canonical worker/brigade owner and draft-only specializations.  
**Reference paths:** `references/RENOVATION_OS_корпоративний_словник_CZ_UA.xlsx`, `references/renovation_os_workers_preview.html`.  
**Product owner:** construction-company owner with low digital literacy; Excel-like simplicity and large buttons are requirements, not enhancements.

## 1. UI and information architecture

- One workspace title per page; no triple breadcrumb/kicker/H1 repetitions. On `/shifts` keep **БРИГАДА І ГРАФІК**, with distinct contextual section headings. On worker page use one **Працівники** H1.
- `/shifts` construction/project cards must summarize the crew dimension of *that project and selected period*: assigned worker count, shifts, planned hours, approved hours, shifts awaiting approval, accrued labor cost. Do not copy estimates, global revenue, profit or unallocated worker payments into these cards.
- `ДЕНЬ / ТИЖДЕНЬ / МІСЯЦЬ` must drive cards, roster and timesheets with a consistent date window in `Europe/Prague` and accessible filters. Changing a period must not mix calendar dates or earning periods.
- Keep project cost summaries in finance and cost breakdown screens. No payroll amount on a project card unless provably allocated to that project from its approved shift hours. No fake zeros for missing sources: show **Дані недоступні / Не розраховано**, with the missing dependency.
- Reuse existing styles, nav and composition; HTML is a behavior reference, not an implementation source. CZ/UA labels use the existing i18n mechanism.

## 2. Owner workflows

**Employees and brigades:** one canonical tenant-scoped registry. Primary specialization CZ/UA is required, validated against APPROVED entries of the owner-controlled corporate catalog; worker kind PERMANENT/BRIGADE; first name required; last name optional; existing brigade required for BRIGADE; optional secondary specializations, and optional effective-dated CZK/hour rate. Do not auto-approve XLSX draft specializations. No ghost/demo brigades. Stable IDs and isolation between tenants.

**Scheduling:** choose STAVBA/project, day/week/month, person(s), start/end and planned hours. Conflict/overlap checks, assignment status and publish/cancel/reschedule with audit. Day/week/month schedule displays only shifts authorized for that viewer. Crew totals derive from assignments, not manual card values.

**Attendance:** the worker starts and ends an authorized shift in own app. Record timestamp on server, shift/assignment reference, optional one-shot location and accuracy at check-in/out (subject to consent), client submission key and timezone. Do not continuously track. Prevent duplicate and cross-project clock actions. GPS is evidence, not infallible verification. No location permission -> explicit, owner-reviewable fallback, not a fake coordinate. Allow manager-approved manual adjustment with reason and immutable audit.

**Timesheets:** distinguish scheduled, clocked, awaiting review, approved and rejected/corrected hours. Only approved hours can feed accrual. Preserve revisions and the approving user's identity.

**Payroll and cash movements:** monthly earning periods, effective hourly rates at time of work, approved hours, project allocation, separately confirmed money movements. Explicit types `ADVANCE`, `SALARY_PAYMENT`, `PRIOR_PERIOD_ADJUSTMENT`; include affected earning period, payment date, worker, amount/currency, method, idempotency key and audit trail. Do not deduct a payment for October from November accrual merely because it was paid in November. Draft vs confirmed must not be conflated. Reverse incorrect movements via documented corrections, not silent overwrite. `accrued` != `paid` != `outstanding`. Where rate/approval data are missing, show uncalculated, not `0 Kč`. Legal payroll/taxes must not be claimed without verified requirements.

**Owner KPIs:** workers, planned shifts, planned hours, approved hours, pending attendance, accrued labor cost, confirmed advances, salaries and old-month top-ups, owed by period and actual bank/cash outflow. Each KPI requires definition, source, date filtering and clear state on missing data. Costs must use approved hour allocation by project; cash outflow is company-wide unless an explicit project allocation exists.

## 3. Worker mobile / social app

- Primary workflow: authenticated Telegram Mini App (if an established Telegram integration exists); otherwise reuse existing secure mobile web authentication and add messenger entry points only as a later verified integration. WhatsApp/other social sharing is not automatically a Telegram-style Mini App.
- Login must be bound to worker ID and tenant; verify Telegram `initData` **on the server** if used; do not trust profile IDs from request body, miniapp parameters or client state. One-time links / OTP if using external messengers; do not put tokens or salary values in shareable URLs.
- Worker sees **only their own** shifts, dates, project and site address, planned/approved hours, attendance status, own accruals and allocated confirmed payments; not colleagues' wages, company finances or other tenants' records.
- Main actions: `ПОЧАТИ ЗМІНУ`, `ЗАВЕРШИТИ ЗМІНУ`, `ПОВІДОМИТИ ПРО ПОМИЛКУ`. Support error/loading/offline/retry and transparent permission prompts. Prevent double-submit. No inaccessible GPS-only dead end.
- Notification preferences and retention policy must be considered. Follow Czech/EU privacy and employment requirements for geolocation, audit and payroll; do not claim regulatory compliance without legal review.

## 4. Canonical boundaries and implementation order

1. `WORKERS-01A` — audit actual DB schema, current catalog approval flow and crew owner. Add/reuse canonical worker registry + minimal create/read/list with specialization and brigade references **only if validated as necessary**. If first dependency is approval flow or applied DB schema, implement only that first boundary and stop.
2. `CREW-02` — canonical project shift assignments and day/week/month owner schedule.
3. `CREW-03` — worker authentication/identity linkage and read-only mobile schedule.
4. `CREW-04` — check-in/out, one-shot location evidence and manager review of attendance.
5. `CREW-05` — timesheet approval and immutable accrual from approved hours + effective rate.
6. `CREW-06` — advance / salary / prior-month adjustment ledger and period balances.
7. `CREW-07` — owner /shifts contextual project cards and finance projection, each from verified canonical sources.
8. `CREW-08` — Excel import/export, regression coverage, UX acceptance and live rollout checks.

This order is a dependency plan, **not** a command to implement all steps in one diff. One verified active STEP only; 1-2 production files preferred, extra files with demonstrated necessity. No parallel service/model/handler, no hardcoded production data, no unrelated refactors. Never alter existing dirty files, env or credentials. Applied schema changes require evidence, migration review and user authorization before production execution.

## 5. Verification and reporting contract

Start with `git status`, diff and history; trace UI -> API -> authorization -> database -> readback. Add targeted regression tests for the actual root cause. Run targeted tests, typecheck and build. Verify real API data and real tenant isolation where permitted. Run manual/live UX checks separately and never call them PASS without actually testing. Log insufficient permissions and external blockers exactly.

Report `MODULE`, `STATUS`, `PROBLEM`, `ROOT_CAUSE`, `CHANGED`, `FILES_CHANGED`, `TESTS`, `TYPECHECK`, `BUILD`, `MANUAL_OR_LIVE_TEST`, `UI_PREVIEW_COMPLETION_PERCENT`, `PRODUCTION_COMPLETION_PERCENT`, `RISKS`, `NEXT_SINGLE_BLOCKER`; write `/tmp/renovation_crew_step.txt` and open in VS Code when possible. Never commit or push without explicit user command.
