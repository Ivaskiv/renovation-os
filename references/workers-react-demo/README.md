# RENOVATION OS — Workers React demo

A self-contained React/TypeScript UI based on `references/renovation_os_workers_preview.html`. This is **preview only** and must not be confused with production Workers/Timesheet/Payroll persistence.

## Files

- `WorkersDemoPage.tsx`: owner dashboard, worker registry, modal, demo timesheet approval, payroll ledger and worker Mini App preview.
- `WorkersDemoPage.css`: component-prefixed dark styles, no page-wide CSS resets.
- `workersDemoData.ts`: explicit fixtures (names/rates from owner's `Prace  (1).xlsx`, 20 draft specializations from bilingual corporate workbook, other records simulated).
- `workersDemoLogic.ts`: pure calculations/validation with no React or backend dependencies.
- `workersFixture.json`: machine-readable extraction/provenance.
- `workersDemoLogic.test.cjs`: targeted tests.

## Integration (no database changes)

In `/Users/viravira/Documents/renovation-os`, copy these four source files into `src/features/crew/`. Add a route or view **inside the existing Crew workspace**, for example:

```tsx
import WorkersDemoPage from './WorkersDemoPage'

// Within existing CrewWorkspace JSX, in the appropriate tab/view:
<WorkersDemoPage />
```

Do not add an extra sidebar or duplicate heading. Do not replace current Supabase-backed features. Keep this preview behind an explicit `DEMO` view until canonical Workers CRUD exists.

## Data integrity

- 5 real **name/rate pairs** came from `Prace  (1).xlsx`, sheet `Řaři`, A2:B6. These are historical rates, not payroll rates in production.
- 20 candidate specializations came from `RENOVATION_OS_корпоративний_словник_CZ_UA.xlsx` and were `Проєкт, затвердити` in the workbook; the demo does not approve them.
- Worker types, specialties, brigade assignment and payment rows are sample data only.
- Five 11-hour rows dated `2026-11-20` are the **user-supplied sample scenario**, status `PENDING`, not plan or GPS proof. Only explicit **demo** approval includes hours in accruals.
- All edits are in memory and reset on page refresh. No API, localStorage, permission escalation, Telegram, GPS or bank transfers.

## Verification

Run targeted pure-logic checks from this folder using the repo's TypeScript binary:

```bash
mkdir -p .verification
npx tsc --target ES2022 --module commonjs --moduleResolution node --strict --skipLibCheck --outDir .verification workersDemoLogic.ts workersDemoData.ts
node --test workersDemoLogic.test.cjs
```

The React component must also be typechecked and built through the existing project React/Vite toolchain after integration. No live database or browser integration is asserted.
