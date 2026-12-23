---
author: claude
branch: main
status: done
---

# Caja, Movimientos and Cajas on separate screens

## Intent
Requested and approved by the owner on 2026-12-23: take the movements and the past sessions out of Caja, and reduce the noise of the filters.

## Scope
- `/caja`: the open cash, its two buttons, and three equal entries: Ver ventas, Movimientos and Cajas. No lists, no filters.
- `/caja/movimientos`: every movement of the open cash by Argentine day, newest first, with the totals by payment method above. No filters. With the cash closed it says so and leads to Cajas.
- `/caja/cajas`: every session, newest first, with one Período selector that starts at Todas. The buttons Todas, Abiertas and Cerradas are gone.
- Ver ventas uses the same selector and keeps its payment method filter. The dates appear only for Personalizado.
- Unchanged: the closing drawer, the session detail and the server. The back link of the detail now leads to Cajas, where it is opened from.

## Checklist (ticked only with observed proof under Evidence)
- [x] Caja with three entries and no filters
- [x] Movimientos by day
- [x] Cajas with one selector
- [x] Same selector in Ver ventas
- [x] Published and checked in production, read only

## Evidence
- `web/src/features/sales/CajaScreen.test.tsx` and `SalesScreen.test.tsx`: the three screens, the grouping by Argentine day, the closed cash and the selector.
- Local build at 375 px with real data, every write blocked: 22 movements over 7 days, 2 sessions, no overflow and no errors.
- Independent review: nothing blocking. Fixed: Movimientos offers to cancel a sale only when its own data says the session is open.
- Published on 2026-12-23 with the owner's yes (`787d0a3`, web only). Read-only check in production at 375 px with every write blocked: three entries and no period selector on Caja, 22 movements over 7 days, 2 sessions starting at Todas, dates only for Personalizado, back link of the detail to Cajas, no errors and no write attempts.

## Notes
- This replaces the movement list on Caja published earlier the same day (`caja-historial-y-panel-de-cierre.md`).
- The test of the status buttons was removed with the buttons. The ones for periods and past sessions now use the selector and the new screen.
- `web/e2e/bikzen-14-detalle-caja.e2e.ts` C1, C2 and C6 look on Caja for data, filters and an export that are not there. C2 and C6 were left out of scope by the owner; the data of C1 is covered by `bikzen-14-movimientos.e2e.ts`. No browser test was run against production.
- Leaving Cajas for a session and coming back starts again at Todas.

## Next
Nothing pending.
