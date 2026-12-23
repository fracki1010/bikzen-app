---
author: claude
branch: main
status: in-progress
---

# Open cash history and closing drawer (BIKZEN-14)

## Intent
Requested by the owner on 2026-12-23: see the whole history of the open cash on the Caja screen, and keep the closing fields out of it.

## Scope
- With the cash open, Caja lists every movement of the session and the totals by payment method. It is the same list as the session detail, so a sale can be opened and cancelled from it.
- "Cerrar caja" opens a drawer with the same fields: counted cash, transfer, Mercado Pago and note. "Confirmar cierre" closes the cash.
- Dismissing the drawer keeps what was typed for that session only.
- Unchanged: opening the cash, the closing rules and the server.

## Checklist (ticked only with observed proof under Evidence)
- [x] Full history of the open cash on Caja
- [x] Closing fields only in the drawer
- [ ] Published and checked in production, read only

## Evidence
- `web/src/features/sales/CajaScreen.test.tsx`: 30 movements listed, fields hidden until the drawer opens, and a session closed from another device.
- Local build at 375 px with the 22 real movements, every write blocked. The cash was not closed.
- Independent review: nothing blocking. Fixed: the drawer could reopen on its own, with the old count, over a session opened from another device; and a failed closing now reads the cash again.

## Notes
- The closing tests now open the drawer and press "Confirmar cierre". What they check did not change. `web/e2e/bikzen-14-detalle-caja.e2e.ts` opens the drawer too, without confirming; it was not run.
- Movements show the hour but not the day, which is hard to follow when a session lasts several days. Not part of this request.

## Next
Publish the web. The server does not change. It needs the owner's yes.
