---
type: analysis
title: Analysis — Caja con detalle, servicio rápido, deudas y anulaciones en el Puesto
description: Cross-check of spec, plan and tasks for bikzen-caja-puesto-deudas: coverage of every criterion, gaps and open risks.
tags: [sdd, analysis]
timestamp: 2026-12-22T14:00:00Z
topic: sdd
slug: bikzen-caja-puesto-deudas
status: complete
---

# Analysis — Caja con detalle, servicio rápido, deudas y anulaciones en el Puesto

> Inputs: [spec](../specs/bikzen-caja-puesto-deudas.md) · [plan and tasks](../plans/bikzen-caja-puesto-deudas.md)

## Coverage: every acceptance criterion has at least one task

| Criterion | Tasks | Status |
|---|---|---|
| BIKZEN-14 C1 hour, type, origin, method, user, amount per movement | T7, T8 | covered |
| BIKZEN-14 C2 open the sale or job from a movement | T8 | covered |
| BIKZEN-14 C3 summary by payment method matches the movements | T7 (done-check: sum equals `expectedCents`) | covered |
| BIKZEN-14 C4 motive required for withdrawals, manual income and cancellations | T9 (in/out), T11 (cancellation) | covered |
| BIKZEN-14 C5 contado vs esperado and difference on close | T9 | covered; the difference view already exists in `CashPanel`, T9 verifies and completes it |
| BIKZEN-15 C1 service with description and price only | T2, T3 | covered |
| BIKZEN-15 C2 small supply quantities, stock drops on charge | existing supply flow | covered by existing behaviour; see gap G2 |
| BIKZEN-15 C3 bike optional, service in the bike history | T2 (`bikeId`), T3b | covered |
| BIKZEN-15 C4 charge in the open session with description and method | T7 (sales are in the movement list) | covered |
| BIKZEN-16 C1 total owed shown on selecting a customer | T5 | covered |
| BIKZEN-16 C2 tapping the total lists each debt | T5 | covered |
| BIKZEN-16 C3 tapping a debt adds it to the cart as a sale item, no stock change | T6 | covered; see gap G3 |
| BIKZEN-16 C4 debt settled, partial balance kept | T6 | covered |
| BIKZEN-16 C5 charge in the open session as debt collection, with customer and method | T6, T7 | covered |
| Anulación 1 only open session | T10 | covered |
| Anulación 2 reason required | T10, T11 | covered |
| Anulación 3 stock restored | T10 | covered |
| Anulación 4 cash out when the sale was cash | T10 | covered |

## Tasks without a criterion

None. T13 (regression and deploy) and T12 (E2E) cover all criteria at the end.

## Gaps and how they are closed

- **G1 — Bike history for services (BIKZEN-15 C3).** The plan had no task for it. Added T3b.
- **G2 — Stock behaviour of supply quantities (BIKZEN-15 C2).** It already works through the existing supply flow, but no task checks it under the new service line. Added to T12 (E2E): a sale mixing a service and a supply must discount only the supply.
- **G3 — Debt type coverage (BIKZEN-16 C3).** Workshop job debts are unverified (risk R6). T4 is a read-only spike that comes first, and T6 depends on it.

## Risks and checks that stay open

- **R1 (tier 2).** T1, T2, T6 and T10 touch money or stored schema. Each needs the three-refuter panel and the owner's approval before merge.
- **R2 (double count).** Covered by T10 done-check: expected cash drops by exactly the cancelled amount.
- **R4 (old sales without `status`).** T1 defaults the field; add a test that reads an old document in T1.
- **R5 (production writes).** Only T13 touches production, and writes need the owner's yes for each run.
- **Missing visual reference.** UI tasks T3, T5, T8 and T11 are built from the story text. Recorded as `review-after`: the owner should approve a sketch or screenshot before merging those tasks.

## Parallelism

T3 and T5 both edit `PuestoScreen.tsx`, so they run in sequence. T9 has no dependency and can run alongside T7. T4 (spike) can run first, while T1 is in progress.

## Verdict

Consistent. All criteria are covered after G1–G3. The plan is ready to implement once the owner approves the start. The three open items for the owner are the visual reference, the tier-2 approvals, and the owner's yes for production writes.
