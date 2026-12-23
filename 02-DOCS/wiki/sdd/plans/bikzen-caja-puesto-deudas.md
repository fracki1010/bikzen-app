---
type: plan
title: Plan — Caja con detalle, servicio rápido, deudas y anulaciones en el Puesto
description: Technical blueprint for the approved spec bikzen-caja-puesto-deudas: contracts, data flow, sequencing, risks and testing.
tags: [sdd, plan]
timestamp: 2026-12-22T13:00:00Z
topic: sdd
slug: bikzen-caja-puesto-deudas
status: draft
---

# Plan — Caja con detalle, servicio rápido, deudas y anulaciones en el Puesto

> Slug: `bikzen-caja-puesto-deudas` · Status: draft · Spec: [bikzen-caja-puesto-deudas](../specs/bikzen-caja-puesto-deudas.md) (approved 2026-12-22)

## Existing structure this plan builds on
- **Sales** (`functions/src/repositories/salesRepository.ts`): `recordSale` writes the sale in a transaction, decrements stock and writes `supplyMovements`. Each sale carries `cashSessionId`.
- **Customer payments** (`customerAccountRepository.ts`): `recordCustomerPayments` writes `customerPayments`. The debt balance is derived: sales with `paymentMethod` `account` or mixed, minus payments. Each payment carries `cashSessionId`.
- **Cash** (`cashRepository.ts`): `currentCashSession` derives expected cash from the open session: cash sales + cash payments − expenses + adjustments. `recordCashAdjustment` writes `cashMovements` with a mandatory `reason`.
- **Puesto UI** (`web/src/features/sales/PuestoScreen.tsx`): cart of supply lines, `CustomerPicker` (shows `Saldo:` as plain text), `SplitPaymentEditor`, `JobChargePanel`.
- **Debts screen** (`DebtsScreen.tsx`): lists debtors and their pending sales; this is the same data the Puesto needs.

## Decisions taken in this plan
- **D1 — Cancellation keeps the sale counted and records an out movement.** A cancelled sale keeps `cashSalesCents` as it is; the cancellation adds a `cashMovements` out entry with reason. This keeps the drawer auditable and avoids a second, implicit correction. Cancelled sales are shown with a status, not removed.
- **D2 — A debt charge is a customer payment, not a new sale.** Paying debts from the Puesto calls `recordCustomerPayments` with the chosen parts. It does not touch stock, and it already counts toward the drawer through `cashPaymentsFor`. This satisfies "no descuenta stock otra vez" by design.
- **D3 — Quick service is a sale line without a supply.** A new line kind `service` (description, unit price, quantity 1) is added to `SaleInput`. It does not touch `supplies` or `supplyMovements`. Optional `bikeId` links it to the bike history.
- **D4 — Partial payment is allowed.** The debt list shows the remaining balance from `getCustomerBalance`; payments reduce it through the existing `recordCustomerPayments`.

## Data flow

```text
Puesto (cart)
  ├─ supply lines ──────────────► recordSale ─► sale + supplyMovements (stock −)     [existing]
  ├─ service line (D3) ─────────► recordSale ─► sale (no stock)                       [NEW line kind]
  └─ debt lines (D2) ───────────► recordCustomerPayments ─► customerPayments          [existing]
                                     └─ counted in the open session via cashSessionId

Cancel sale (open session only)
  └─ cancelSale ─► sale.status = cancelled ─► supplyMovements (stock +)              [NEW]
                └─► recordCashAdjustment(out, reason) when cash                       [existing function]

Caja detail (BIKZEN-14)
  └─ movements = sales + customerPayments + cashMovements of the session, merged by time   [NEW read model]
```

## Contracts

### API (functions/src/routes)
- `POST /api/sales` — accepts lines of kind `supply` (existing) or `service` (new: `description`, `unitPriceCents`, optional `bikeId`). Validation at the boundary: description required, price > 0.
- `POST /api/sales/:id/cancel` — body `{ reason }`, requires admin, rejects if the sale's session is not the open one or the sale is already cancelled. Atomic transaction: sale status, stock restore, cash adjustment.
- `GET /api/cash/sessions/:id` also returns `timeline` (the merged movement list: hour, type, origin, payment method, user, amount, link to source) and `totalsByMethod`. Replaces the planned `/api/cash/current/movements`: the detail already read the same records, and this also covers closed sessions.
- Debt payments from the Puesto reuse `POST /api/customers/:id/payments` (existing contract). No new route.

### Types (functions/src/repositories/salesRepository.ts)
- T1 adds only `SaleStatus = "confirmed" | "cancelled"` and writes `status: "confirmed"` on every new sale. Existing documents without the field are read as `confirmed`.
- T2 adds the `service` line kind (`SaleLineInput` becomes a union). It is added with its first use, not earlier.
- Sale types are not in `shared/`: that package only has costing and quantity helpers.

### Web
- `PuestoScreen`: "Servicio rápido" button next to the search, opens a small form (description, price, optional bike), adds a service line to the cart.
- `CustomerPicker`: the `Saldo:` text becomes a button that opens the debts list inline (BIKZEN-16 criterion 2).
- New `DebtsPanel` (reuses `DebtsScreen` data): each debt has a checkbox and an amount field for partial payment; adds the chosen debts to the cart as payment lines.
- `CashPanel` / `CajaScreen`: movement timeline, "Cancelar venta" action with mandatory reason, closing shows contado vs esperado and the difference (BIKZEN-14 criterion 5 is already partially present).

## Sequencing (dependency order)
1. **Types and validation** (shared + functions): `service` line kind, `Sale.status`. No behaviour change yet; existing tests must stay green.
2. **Servicio rápido end to end** (BIKZEN-15): `recordSale` accepts service lines, Puesto button and form. Independent of 3 and 4.
3. **Debt charge from the Puesto** (BIKZEN-16): debt listing, add to cart, charge through `recordCustomerPayments`. Depends on nothing above.
4. **Cash movement read model** (BIKZEN-14 criteria 1–3): merge sales, payments and cash movements; the timeline UI. Depends on 2 and 3 because it reads their records.
5. **Reason on movements and closing difference** (BIKZEN-14 criteria 4–5): reason required in the UI for in/out; difference shown after close.
6. **Cancellation** (spec Anulación): transaction, route, UI action. Last, because it touches stock and cash together.

Tasks 2 and 3 both edit `PuestoScreen.tsx`, so they run one after the other, not in parallel. Tasks 4–6 are sequential.

## Risks
- **R1 — Tier 2 (schema change and money).** `SaleLine` union and the cancellation transaction change stored documents and cash totals. `rsc risk` will classify these paths as tier 2: the three-refuter panel and a human approval before merge. Plan for it; do not expect a self-merge.
- **R2 — Double counting in the drawer.** D1 only works if cancelled sales are never subtracted from `cashSalesFor` as well as adjusted. Test explicitly: a cancelled cash sale of $100 must move the expected cash by −$100, not −$200.
- **R3 — Stock restore must match the discount.** Cancellation restores the quantities recorded in `supplyMovements` for that sale. If a supply was later edited, the restore uses the recorded movement, not the current supply.
- **R4 — Missing `status` on old sales.** Old documents have no status field. All reads must treat a missing status as `confirmed`.
- **R7 — Balance counts cancelled sales (found in T1, 2026-12-22).** `getCustomerBalance` sums every account sale without looking at `status`. T10 must make it skip cancelled sales, or a cancelled debt keeps showing as owed.
- **T5 status (2026-12-22):** code done. Backend: `allocateDebts` (pure FIFO rule, A4 in the spec, 4/4 tests) and `listOpenDebts` with route `GET /api/customers/:id/debts`, which gives each open debt its description, bike (for workshop jobs) and pending amount. Web: the balance is a button when `CustomerPicker` gets `onBalanceClick`; a drawer lists the debts (new `CustomerDebts.tsx`). Tests: sales folder 36/36 (new UI test covers balance → list → pending amount). Typecheck passes in both packages. Not verified here: `listOpenDebts` reads Firestore (needs the emulator or test environment). The test file `PuestoScreen.test.tsx` also has two describes (`cash gate`, `accounts`) that were added outside this session; left untouched.
- **T6 status (2026-12-22, tier 2, not verified against Firestore):** `recordSale` takes `debtPaymentCents`. The debt takes the first money (`splitDebtParts`, 3/3 tests) and each part becomes a `customerPayments` doc in the same transaction as the sale. Rules: a debt needs a customer, cannot be mixed with an account part, and cannot exceed the balance. Puesto: "Agregar al carrito" in the debts drawer, shown as "Deuda anterior" with "Quitar", charged in the same "Cobrar". Known limit: concurrent charges (see the race fix note). An earlier note about sales stored with `payments: []` was wrong: the parts must add up to items plus debt, so the sale always keeps parts for its own total. Sales folder 37/37, functions typecheck and repo unit tests 15/15.
- **T10 status (2026-12-22):** deployed to production with T11 (`661fd9c`); had to ship together with it, whose screen knows the new "cancellation" rows. `cancelSale` runs in one transaction. Cash leaves as an "out" adjustment with `saleId` (D1); other methods only get derived timeline rows. Reads of debts, bike history and sales per method skip cancelled sales. Three independent reviewers (correctness, security, tests): nothing blocking. `rsc risk` says tier 1; treated as tier 2 because it moves money.
- **T13 status (2026-12-22):** closing record in [verification](../verifications/bikzen-caja-puesto-deudas-2026-12-22.md): FAIL with 3 open items, none about money or stock; two were closed on 2026-12-23 (spec amended to charge by amount; operations per method in `e8329e1`, deployed) and lint was added in `b27b86d`. Verdict now PASS; closing a real cash session in the browser is still to be seen. `f89bf05` (Spanish refusal, service name in "Ver cobro") deployed on 2026-12-23.
- **T12 status (2026-12-22):** done, except closing a real cash session. Cancellation: `web/e2e/anulacion-venta.e2e.ts` ran once in production with the test user and the owner's OK: a $ 1 cash sale (`BiwmHS5sGU5P8VtRIcRH`) took 1 unit and added $ 1; after cancelling it with a reason, stock (44) and expected cash were back to the initial values. Each run leaves one cancelled sale. The `bikzen-14-movimientos` selector now looks for a sale by name, approved by the owner. `web/e2e/servicio-y-deuda.e2e.ts` ran once in production with the owner's OK and "Cliente Prueba": $ 1 on account (`S61DyWmei4xBvzYIwJAz`), then a quick service on a bike + one unit + that $ 1 of debt in cash (`HXepnFLVeWkNkkguBtX6`), then only that sale cancelled. Result as expected: cash + $ 1, stock 44 to 43, customer balance unchanged, service gone from the bike history. Not tested in the browser: closing the cash session, and a debt that reaches zero leaving the list (BIKZEN-16 4, unit tests only).
- **Defect found in T12 (BIKZEN-16 3-4), fixed, deployed to production in `59bcb8a` (2026-12-22), Functions first, then hosting; read-only check passes, no debt was charged alone in production and the server refusal was only seen on the emulator:** a debt alone in the cart is now charged as a customer payment (`POST /api/customers/:id/payments`), as the Deudas screen does; a debt cannot be charged on account. The old test asserted the button was disabled in that case; that line changed with the rule. One reviewer: nothing blocking. Overpayment closed too (owner's OK, 2026-12-22): that endpoint now refuses more than what is owed inside its transaction, with the same lock as the sales (409 `DEBT_ALREADY_PAID`). Before it, three simultaneous payments of the same debt were all stored (reproduced on the emulator). So a customer can no longer leave money in advance. Three old tests paid without a debt as setup; an account sale was added before the payment, no assertion changed. Second reviewer: nothing blocking. A debt charged together with a sale now gives the same reason in Spanish and only the debt leaves the cart (`f89bf05`). Before the fix, the Puesto could not charge a debt alone. "Cobrar" stays disabled without a product or service (`chargeDisabled` in `PuestoScreen.tsx`) and `POST /api/sales` refuses empty `lines`. The Deudas screen can charge it alone.
- **T11 status (2026-12-22):** deployed to production in `2e1217f`, Functions first, then hosting. Read-only check in production passes; the `bikzen-14-movimientos.e2e.ts` selector was fixed in T12. The sale drawer in the session detail has "Anular venta" with a mandatory reason, only for confirmed sales of the open session. A job row still opens the job; its "Ver cobro" button opens the charge, where it can be cancelled. Cancelled sales show "Anulada" in the movements and in the sales list, and the stock history shows "Venta anulada". One independent reviewer: nothing blocking; lost responses, focus and the debt wording were fixed after it. Not tried yet against the real API from the screen: that is T12.
- **T10 rules, approved by the owner (2026-12-22):** (a) an account sale is refused when the customer owes less than its account part, because payments are not tied to a sale; (b) a debt payment charged together with the sale is kept, only the sale is undone; (c) cancelling a job charge leaves the job ready to be charged again, without touching stock.
- **T9 status (2026-12-22):** deployed to production in `2c93327` (hosting only). The mandatory reason already existed in the form and in the API; a web test now covers the form. The difference after closing, and in the closed session detail, is now also said in words ("Faltan", "Sobran", "Cuadra"). Web 179/179. The reason for a cancellation belongs to T10.
- **Emulator time limit (2026-12-22):** the T8 publish went out although the functions run just before it had 12 failures, because the publish script hid the exit code. That run's error text was not kept. Later runs: 1 of 3 failed one test on the 5 s limit; with `--testTimeout=60000`, 12 of 12 runs passed 242/242, with several tests taking 4 to 7 s. Read as emulator pauses, not wrong results. Use the longer limit when running the suite.
- **T8 status (2026-12-22):** deployed to production in `a53b3a2`, Functions first, then hosting. Read-only e2e with the test user passes (`web/e2e/bikzen-14-movimientos.e2e.ts`, 13 movements). The session detail (`/caja/:id`) has a "Movimientos" section with time, kind, description, method, user and signed amount, plus totals per method. A sale row opens a drawer with its items (there is no sale page); a job row opens the job; a debt payment opens the customer. The API adds `lines` to each sale and fills the job or customer name in the row. The older per-type lists stay below, because the existing CajaScreen test asserts them. Functions on the emulator 242/242; web 175/175.
- **T7 status (2026-12-22):** code done, deployed to production in `ad24c07` (Functions only). `cashTimeline` (pure) builds one row per payment part. No record stored its user before, so every write that moves cash (sale, job charge, debt payment, purchase expense, manual adjustment) now stores `createdBy { uid, name }` from the verified token; older records show no user. Account parts appear as `account` rows: owed, not collected. Full `functions` suite on the emulator: 242/242, including rules and integration.
- **Deploy (2026-12-22):** `6c92494` to production, Functions first, then hosting. Read-only e2e with the test user: BIKZEN-15 entry, BIKZEN-16 C1 and C2 pass (3/3). No debt charge or quick service sale was made in production.
- **T6 race fix (2026-12-22):** the debt-vs-balance check moved inside the transaction (`owedCentsInTx`). The transaction reads the customer document and writes `lastDebtChargeAt` (`markDebtChargeInTx`), so two debt charges of the same customer conflict under Firestore's read-then-write rule; the loser retries and sees the winner's payment. Emulator: the concurrency tests (2 and 5 simultaneous charges) pass, but they also pass with the lock removed, so the emulator does not reproduce the race. The lock rests on the documented transaction rule, not on a reproduced failure. Still open: the emulator cannot prove it; the owner accepted this risk for the 2026-12-22 deploy.
- **T6 emulator verification (2026-12-22):** new `functions/test/contract/debt-charge-api.test.ts` (10 tests, including the concurrent charges added with the race fix: debt charge total and split, debt listing, refusals without customer, above balance, and mixed with account; service bike ownership; service history by bike; service without stock movement). Run with `npx firebase-tools@15.39.0 emulators:exec --only firestore --project demo-bikzen "npx vitest run <files>"` over the seven sales-related contract suites: 66/66 pass. Not run: the rest of `functions/test/` (rules, other contracts). 
- **R8 — Bike must belong to the customer (found in T3b, closed in code 2026-12-22).** `recordSale` rejects a service bike whose `customerId` differs from the sale's `customerId` (400). The Puesto now sends the chosen customer on every sale, and `parseSale` accepts it for every payment method. Not verified here: the rejection needs the emulator. When the cashier changes the customer, the Puesto drops the bike from the services already in the cart (the services stay). Decided 2026-12-22 to avoid refused sales. Typecheck passes; sales folder 35/35.
- **T3b status (2026-12-22):** code done. Backend: `recordSale` stores `serviceBikeIds` at the top level of the sale (Firestore cannot query inside the `lines` array); `listBikeServices` and the pure `bikeServiceEntries` rule; route `GET /api/bikes/:id/services`. Web: optional bike select in the quick-service drawer (shown when a customer is chosen); "Servicios rápidos" list in the bike detail. Tests: `bikeRepository` rule 3/3, `salesRepository` 5/5, BikeDetail 5/5, sales folder 35/35. Typecheck passes in both packages. Not verified here: the Firestore query `array-contains` (needs the emulator or the test environment) and the other `customers` test files, which cannot start their workers in this environment.
- **T3 status (2026-12-22):** code done. "Servicio rápido" button next to the search opens a drawer with description and price; the service adds a line to the cart, to the total, and to the submitted sale as `kind: "service"`; "Cobrar" counts only valid supply lines plus services; the fixed total bar shows for service-only carts. Bike choice is NOT in T3: it belongs to T3b. Tests: PuestoScreen 14/14 (one new flow test); sales folder 35/35. Full web suite did not finish in this environment (timeout; an earlier run showed worker start errors, not test failures).
- **T2 status (2026-12-22):** code done. `service` line kind in `SaleLineInput`, `isServiceLine` guard, stock reads and movements only for supply lines, bike existence checked in the transaction, route validation (description ≤ 200 chars, integer price > 0, optional bike). Typecheck passes; 5 unit tests pass. NOT verified here: "service sale creates no supplyMovements" and "invalid price rejected at the repository" need the Firestore emulator; `functions/test/contract/sales-api.test.ts` may assert the old stored line shape and must run before merge.
- **T1 status:** done. `saleStatusOf` added and tested (3 unit tests pass). `status: "confirmed"` written by `recordSale` and `chargeJob`. Typecheck passes. The contract tests under `functions/test/` could not run here: they need Firebase credentials or the Firestore emulator (`Could not load the default credentials`). They must run before merge.
- **R5 — Test data on production.** Stories say the test runs against production with the test user. Writes (sales, cancellations, debt payments) need the owner's explicit yes per run. Read-only checks first, as in earlier cycles.
- **R6 — Resolved by T4 (2026-12-22, read only).** There is one kind of debt: a sale with an account part (`paymentMethod` `account`, or mixed with `accountCents`). Workshop jobs charged on account are sales too: `chargeJob` writes a sale with `jobId` and `customerId`, so they count in `getCustomerBalance` like any other. Services with no sale do not create debt. The debt list therefore shows sales with an account part, and shows the bike and job description when `jobId` is set. Balance = account sales − customer payments.

## Testing strategy
- **Unit (Vitest), functions:** service line validation; cancellation rule (stock restored, cash out only for cash sales, rejected for closed sessions); partial payment; merged movement list sums equal `expectedCents`.
- **Unit (Vitest), web:** Puesto service form; debt list with partial amount; caja timeline rendering with a missing status.
- **E2E (Playwright), test environment first:** one test per acceptance criterion in the spec, using test product and customer created for the run, never production records. Production run only after the owner's yes.
- **Regression:** the existing PuestoScreen, CajaScreen and DebtsScreen tests must keep passing (they are the contract for current behaviour).

## Out of this plan
- Filters and export of the caja (excluded by the owner).
- Equipo, lugares, transferencias, stock mínimo (Fint, excluded).
- Visual reference: still pending. The Puesto and caja screens are built from the story text until the owner approves a sketch or screenshot.

## Tasks

Order is the dependency order. Risk tier is the forecast from `rsc risk` by path: 0 docs, 1 ordinary code, 2 money, schema or auth (panel and human approval before merge). Each task's done-check is a command or an observable result.

| ID | Task | Covers (spec) | Tier | Depends on | Done-check |
|---|---|---|---|---|---|
| T1 | Add `service` kind to the `SaleLine` union and `Sale.status` (default `confirmed` when missing) | Prep for BIKZEN-15 C1, Anulación | 2 | — | `npm run typecheck`; existing sales tests green |
| T2 | `recordSale` accepts `service` lines (description, price > 0, optional `bikeId`), no stock change | BIKZEN-15 C1, C3 | 2 | T1 | Vitest: service sale creates no `supplyMovements`; invalid price rejected |
| T3 | Puesto "Servicio rápido" button and form next to the search, adds a service line to the cart | BIKZEN-15 C1, C4 (cart side) | 1 | T2 | PuestoScreen test: service added to cart; sale without customer works |
| T3b | Service appears in the bike's history when a bike is chosen | BIKZEN-15 C3 | 1 | T2 | Vitest on bike history: service listed for its `bikeId` |
| T4 | Spike (read only): confirm debt types from workshop jobs (`chargeJob` with `account`) and how they show in `getCustomerBalance` | BIKZEN-16 C1, C2 (risk R6) | 0 | — | Written result in plan R6: which debt types exist |
| T5 | Puesto: `Saldo:` becomes a button; debts panel lists each debt (date, description, bike, pending amount) | BIKZEN-16 C1, C2 | 1 | T4 | PuestoScreen test: total shown; tapping lists each debt |
| T6 | Add debts to the cart as payment lines (total or partial) and charge through `recordCustomerPayments`; no stock change; remaining balance shown | BIKZEN-16 C3, C4, C5 | 2 | T5 | Vitest: partial payment leaves the remaining balance; full payment removes the debt from the list |
| T7 | Read model: merged movements of the open session (sales, customer payments, cash movements) with hour, type, origin, method, user, amount, source link | BIKZEN-14 C1, C2, C3 | 1 | T2, T6 | Vitest: sum of movements equals `expectedCents`; each row has all fields |
| T8 | Caja timeline UI with links to the sale or job | BIKZEN-14 C1, C2 | 1 | T7 | CajaScreen test: each row shows time, type, origin, method, user, amount; link opens the source |
| T9 | Verify and complete reason on in/out movements and difference shown after close | BIKZEN-14 C4, C5 | 1 | — | Test: manual movement cannot be saved without reason; closing shows contado, esperado and difference |
| T10 | Cancel sale (open session only): transaction that sets `status = cancelled`, restores stock from `supplyMovements`, writes cash out (reason) when cash | Anulación 1–4 | 2 | T1, T7 | Vitest: stock restored; cash expected drops by exactly the sale amount (R2); closed session rejected |
| T11 | Cancel action in the caja with mandatory reason | Anulación 2 | 1 | T10 | CajaScreen test: reason required; cancelled sale shows status |
| T12 | E2E tests in the test environment, one per acceptance criterion, with test data created for the run | All | 1 | T3–T11 | Playwright suite green in test environment |
| T13 | Regression and typecheck on all packages, then deploy hosting, then production read-only check | All | 1 | T12 | `npm test`, `npm run typecheck`, build; production read-only test; writes only with owner's yes |
