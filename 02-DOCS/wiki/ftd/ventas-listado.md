---
author: claude
branch: main
status: done
---

# Sales list (BIKZEN-6, 7 and 8)

## Intent
The owner sees every sale of a period, filters it by payment method and opens one to see what was sold. Approved by the owner on 2026-12-23. The stories come from KAN-7, and the owner wants the list in Bikzen as well.

## Scope
- Screen `/caja/ventas`, opened from Caja. Admin only.
- `GET /api/sales?from&to`: Argentine calendar days, both included, at most 366 days, newest first.
- Rules: a cancelled sale is shown and does not add; an account sale adds as sold; a split sale appears under each method and adds only that part; debt payments are not listed.
- Out of scope: export, search by customer, cancelling from this screen, and the cheque and "other" methods (BIKZEN-2).

## Checklist (ticked only with observed proof under Evidence)
- [x] BIKZEN-6: list with date, time, total and payment method, newest first
- [x] BIKZEN-7: filter by payment method, with the total of the period and filter
- [x] BIKZEN-8: detail with products, quantities, unit price and total
- [x] Clear message when there are no sales
- [x] Drawers open on the screen, not at the bottom of a long page (bug already in production, found here)
- [x] Read-only check in production after publishing

## Evidence
- `functions/test/contract/sales-list-api.test.ts`: day limits, own company only, lines, job discount, older sales, invalid periods, 401 and 403.
- `web/src/features/sales/SalesScreen.test.tsx`: the four rules, the detail, empty and invalid periods, "Ver más ventas".
- Full run on 2026-12-23: functions 274/274, web 209/209, shared 7/7, lint and types clean, build OK, 0 known vulnerabilities in production dependencies.
- Local build at 375 px with real data, read only: 9 sales add up to $30,532.14 and 2 cancelled ones do not add. The list was built from the cash sessions, because the new endpoint is not published yet.
- Drawer measured in production: its sheet was at 3478 px on an 812 px screen. With the local build it is fully on screen, in Ventas and in Caja.
- Independent review: nothing blocking. The time now always uses the Argentine time zone, the total is announced to screen readers, and a cancelled split sale has its own test.
- Production on 2026-12-23, read only: the 11 sales match the cash sessions by id, total and status. Cash $12,181.09, transfer $13,350.05 and account $5,001.00 add up to the $30,532.14 shown. Every detail adds up to its sale. The four KAN-7 checks pass, and anonymous requests get 401.

## Notes
- The period is read whole and filtered in the browser, so the total always matches the list. If a year holds many thousands of sales, move the total to stored daily sums.
- A job charge stores no lines, so its detail comes from the job. If the job was edited after it was charged, the screen says so.
- Two Caja tests looked for every link on the screen. Their search is now limited to the sessions section, because Caja has a new link. A third one expected the time in the time zone of the machine; it now expects Argentine time.

## Next
Published on 2026-12-23. BIKZEN-6, 7 and 8 are closed. Cheque and "other" stay in BIKZEN-2.
