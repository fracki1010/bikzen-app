---
author: claude
branch: main
status: done
---

# Origin of movements and closing by payment method (BIKZEN-14)

## Intent
Complete what BIKZEN-14 still lacked: where each movement was made, who opened and closed the drawer, a check of the other payment methods at closing, and a closing note. Approved by the owner on 2026-12-23.

## Scope
- Origin: sales and job charges come from Puesto, purchases from Stock, adjustments and cancellations from Caja. It is worked out from the kind of movement. Debt payments store it (`origin`: `counter` or `debts`), because both screens record them.
- A session stores `openedBy`, `closedBy`, `closingNote` and `methodCounts`.
- Rules: a method left empty is "Sin verificar", not a zero difference; "A cuenta" is not part of the closing; the main difference is still cash only; a closed session and its note cannot be changed.
- Older data is not filled in: debt payments without origin say "Origen sin registrar", and older sessions show "Sin usuario".
- Out of scope: filters and export (decided earlier), and the customer and bike on each movement.

## Checklist (ticked only with observed proof under Evidence)
- [x] Origin on every movement
- [x] Who opened and who closed
- [x] Optional check of transfer and Mercado Pago, each with its difference
- [x] Closing note, shown in the session detail
- [x] Read-only check in production after publishing
- [ ] A real closing seen in production (it writes, so it needs the owner)

## Evidence
- `functions/test/contract/cash-api.test.ts`, "closing by payment method", and `functions/src/repositories/cashTimeline.test.ts`.
- `web/src/features/sales/CajaScreen.test.tsx`: what is sent at closing, the closed session, and an older session.
- Full run on 2026-12-23: functions 281/281, web 213/213, shared 7/7, lint, types and build clean, 0 known vulnerabilities in production dependencies.
- Local build at 375 px with real movements, read only. The new fields were added to the response by hand, because the server is not published yet.
- Independent review: nothing blocking. A count or note typed before another device closed the session no longer reaches the next closing.
- Production on 2026-12-23, read only: the 19 movements show their origin, and the 3 older debt payments say it is not registered. The closing form shows transfer, Mercado Pago and the note. The expected transfer ($14,350.05) equals the total of the movements. Nothing was written.

## Notes
- Three assertions in the Puesto and Debts tests now include `origin` in the request. One more field is sent; nothing else changed.
- The invalid amount message gave "1.000,00" as an example, but amounts with a thousands dot are refused. The example is now "1000,00".

## Next
Published on 2026-12-23. BIKZEN-14 stays open until a real closing is seen.
