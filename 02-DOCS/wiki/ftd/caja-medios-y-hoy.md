---
author: claude
branch: main
status: in-progress
---

# Caja by payment method, and the Hoy filter

## Intent
Asked by the owner on 2026-12-23: Caja only shows cash. Show how much there is in every payment method, and a "Hoy" filter in Movimientos and Ventas.

## Scope
- Caja shows, under the cash in the drawer, what came in by transfer and by Mercado Pago in the open cash.
- Movimientos: "Toda la caja" or "Hoy". The totals by method follow the filter.
- Ventas: "Hoy" and "Este mes" one tap away. The period selector stays and both move together.
- The server does not change: it already sent these amounts.
- "A cuenta" is not in Caja: it is money not received yet. Movimientos shows it as "A cuenta (sin cobrar)".

## Checklist (ticked only with observed proof under Evidence)
- [x] Caja by payment method
- [x] Hoy in Movimientos and Ventas
- [ ] Published and checked in production

## Evidence
- New tests in `CajaScreen.test.tsx` and `SalesScreen.test.tsx`. Web 247/247, types, lint and build clean.
- Local build with real data at 1440 and 375 px, every write blocked, none attempted: no horizontal overflow.
- Independent review: no wrong amounts. Fixed: the other methods read as part of the drawer, so they have their own title.

## Notes
- A sale from another day cancelled today shows only its cancellation under "Hoy", so a method can be negative.
- "Hoy" is worked out when the screen refreshes: left open past midnight, it changes with the next touch.

## Next
Publish the web with the owner's yes.
