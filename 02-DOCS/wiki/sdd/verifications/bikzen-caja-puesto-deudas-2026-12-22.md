---
type: verification
title: Verification — bikzen-caja-puesto-deudas — 2026-12-22
description: Closing evidence for the cash detail, quick service, debts and cancellation feature, with its open items and rollback plan.
tags: [sdd, verification]
timestamp: 2026-12-23T03:00:00Z
topic: sdd
slug: bikzen-caja-puesto-deudas
source_state: f89bf05 (code clean; unrelated docs uncommitted)
---

# Verification — bikzen-caja-puesto-deudas — 2026-12-22

[Spec](../specs/bikzen-caja-puesto-deudas.md) · [Plan](../plans/bikzen-caja-puesto-deudas.md)

Production runs `59bcb8a`. `f89bf05` (Spanish refusal for a debt charged with a sale, service name in "Ver cobro") is local only.

## Gate (one run on `f89bf05`)
- `npm run typecheck`: PASS
- functions on the Firestore emulator (`--testTimeout=60000`): PASS, 269/269
- web: PASS, 201/201 · shared: PASS, 7/7
- `npm run build -w web`: PASS
- `npm audit --omit=dev`: 0 vulnerabilities
- Lint: NOT RUN, the project has no lint script

## Acceptance criteria

Contract tests are in `functions/test/contract/`, web tests in `web/src/features/sales/`. "Production" means one run with the test user, approved by the owner.

| Criterion | Result | Evidence |
|---|---|---|
| BIKZEN-14 1, row data | Met | `cashTimeline.test.ts`, `cash-api`, `counter-debts-cash-api`, `CajaScreen.test`; production, read only. Kind and origin share one label plus the description |
| BIKZEN-14 2, open sale or job | Met | `CajaScreen.test`, `CancelSale.test` |
| BIKZEN-14 3, totals equal the rows | Met | `counter-debts-cash-api` (every method), `cancel-sale-api` (cash) |
| BIKZEN-14 4, mandatory reason | Met | `cash-api`, `cancel-sale-api`, `CajaScreen.test`, `CancelSale.test` |
| BIKZEN-14 5, counted, expected, difference | Met in tests | `counter-debts-cash-api` reads the closed session back; `CajaScreen.test`. Not tried in a browser |
| BIKZEN-15 1, description and price only | Met | `debt-charge-api`, `PuestoScreen.test` |
| BIKZEN-15 2, supplies lower the stock | Met | `counter-debts-cash-api` (service + 0.5 unit); production |
| BIKZEN-15 3, optional bike and its history | Met | `debt-charge-api`, `PuestoScreen.test`; production |
| BIKZEN-15 4, shown in the open session | Met | `counter-debts-cash-api`; production |
| BIKZEN-16 1, total owed | Met | `PuestoScreen.test`; production |
| BIKZEN-16 2, debts one by one | Met | `counter-debts-cash-api` (job with bike), `PuestoScreen.test`; production |
| BIKZEN-16 3, tap a debt to add it | **PARTLY** | The amount goes to the cart without touching stock, but one debt cannot be picked: an amount is typed and the oldest debts are settled first (A4) |
| BIKZEN-16 4, paid or partial | Met | `counter-debts-cash-api` (partial, then the list is empty). A paid debt leaving the list was not seen in production |
| BIKZEN-16 5, shown as a debt payment | Met | `counter-debts-cash-api` (customer and method); production |
| Cancellation 1 to 4 | Met | `cancel-sale-api`, `CancelSale.test`; production (stock 44, 43, 44; cash back to its initial value) |

Spec section 1 also promises the number of operations per payment method. **NOT MET**: the summary shows only amounts.

Constitution: isolation between companies and the staff refusal are tested for the new routes (`counter-debts-cash-api`, `cancel-sale-api`). Employees can read quick-service sale prices in the bike history, as they already do for workshop jobs; costs are never sent.

## Tasks
T1 to T11: done, evidence in the plan. T12: done except closing a real cash session in a browser. T13: this record.

## Closing review
Two independent reviewers (correctness against the spec, tests as evidence): nothing blocking.
- Missing tests were added in `counter-debts-cash-api.test.ts` and `PuestoScreen.test.tsx`. Four deliberate defects in a scratch copy (close not stored, payments ignored in the debt list, two cross-company reads) each made them fail.
- Left as is, minor:
  - After a refused debt, a split payment has to be typed again; "Cobrar" stays disabled while the parts do not match.
  - Two services with the same description on one bike in one sale repeat a React key.
  - Through the API only, a debt charged with a sale accepts "card" and an inactive customer.
- "Ver cobro" shows the current services of the job, not a copy from the moment it was charged.

## Not run
- **HERRAMIENTA-AUSENTE** — lint: no tool configured; nothing ran in its place.
- **SUSTITUIDA** — simultaneous charges on real Firestore: only the emulator ran. It showed the overpayment without the check, but cannot prove the customer lock by itself.
- **SUSTITUIDA** — browser check of `f89bf05`: component tests only; layout was not seen.
- **HERRAMIENTA-AUSENTE** — production server logs: the log command failed, so logged errors are unknown.
- `web/e2e/bikzen-14-detalle-caja.e2e.ts` checks filters and export, which the owner left out of scope. It is outdated and was not used.

## Rollback plan
- `f89bf05`: not deployed; `git revert f89bf05`.
- `59bcb8a` and `d6416a4`: `git revert 59bcb8a d6416a4`, build, deploy Functions, then hosting. No data to migrate. It brings back the overpayment risk.
- Do not go back past `661fd9c` without a plan for the data: older code counts cancelled sales as owed and does not know them.

## Update 2026-12-23: `f89bf05` deployed
Functions first, then hosting. This replaces "local only" and "layout was not seen" above. Checked in production in a browser, with every write stopped before the server: "Ver cobro" names the service of a real charge; the refusal shows in Spanish, only the debt leaves the cart and the service stays. That refusal was simulated in the browser; the real one was only seen on the emulator. Cash, stock and the test customer's debt did not change. To roll back: `git revert f89bf05`, build, deploy Functions, then hosting.

## Update 2026-12-23: items 1 and 2 closed
- Item 1: the owner accepted charging by amount; the spec was amended, so BIKZEN-16 3 is met.
- Item 2: `e8329e1` (deployed on 2026-12-23, hosting only; read-only production check passes) shows the number of operations per method, counted from the same rows as the amount. Web 201/201, build and typecheck pass; functions unchanged since the 269/269 run. Seen at 375 px with production data, reads only: 14 + 2 + 3 operations for 19 movements. One reviewer: nothing blocking.
- Still open: item 3 (lint), and closing a real cash session in the browser. Verdict stays FAIL until lint exists or the owner changes that rule.

## Update 2026-12-23: item 3 closed, verdict PASS
- `b27b86d` (local) adds `npm run lint` (oxlint) and runs it first in `scripts/verify.sh`. It passes, and it was seen to fail on an unused variable and on two broken React hooks.
- Run on the same code: lint, typecheck and build pass; functions 269/269, web 201/201, shared passes; 0 production vulnerabilities. One reviewer: nothing blocking.
- **Verdict: PASS.** Every criterion has evidence. Still to be seen by a person: closing a real cash session in the browser (BIKZEN-14 5, covered by tests).

## Verdict: FAIL, 3 open items (first closing run)
1. BIKZEN-16 3: choose a single debt, or the owner accepts charging by amount.
2. Number of operations per payment method, or the owner drops it from the spec.
3. Lint, required by the constitution, does not exist in the project.

None of them is a money or stock defect. Closing a real cash session in the browser is also pending.
