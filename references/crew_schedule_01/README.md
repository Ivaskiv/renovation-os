# CREW-SCHEDULE-01 — reference implementation

This artifact provides a **working pure scheduling engine** and a React demo UI source for integrating into the user's current Renovation OS repository. It is NOT a production deployment and should NOT be copied blindly on top of the current locally modified files.

## Owner interaction

1. **ПРАЦІВНИКИ:** existing worker registry and modal.
2. **ГРАФІК:** select STAVBA, workers, dates (up to 31 days), weekdays, start/end and break -> preview -> explicitly create plan (demo).
3. **ТАБЕЛЬ:** plan vs. owner-reported and approved hours; keep the five 11-hour entries as owner-reported pending.
4. **ВИПЛАТИ:** financial transactions distinct from accrual; initial confirmed payments in UI are 0, since the previous ledger fixtures were synthetic.
5. Worker Mini App prototype accessible only in separate demo tab; no actual auth/GPS.

The earlier standalone dark project grid is removed in this reference; **keep the actual project cards and the canonical dictionary in CrewWorkspace**. Hide the old unavailable schedule only in demo mode and avoid nested duplicated navigation.

## Safeguards

- Existing reported/approved shifts are immutable by planning; only empty planned fields may be attached.
- Existing planned shift at the same worker/date/project is idempotent if equal; conflicts or other project allocation cancel the entire batch.
- No AI approvals, DB writes, GPS proof, payroll transfers, fake production data or localStorage.
- Current `WorkersDemoPage` after integration on the user's Mac may diverge from this older bundled reference; **merge surgically, not wholesale**.

## Local targeted tests

`tsc --target ES2022 --module commonjs --moduleResolution node --strict --skipLibCheck --outDir .verification workersDemoLogic.ts workersDemoData.ts && node --test workersDemoLogic.test.cjs`

13/13 pure-logic tests passed in the artifact environment. TSX syntax transpilation passed. Full project React typecheck, lint, build and live browser test **not performed**: current Mac repository is not accessible here.
