---
author: claude
branch: main
status: done
---

# Desktop layout

## Intent
Reported by the owner on 2026-12-23: the app looks very bad on desktop. The review found the phone screens shown on a wide window, some as a 416 px strip and others stretched to 1072 px. The owner approved a three-step fix, built locally first.

## Scope
- From 1024 px up only. Phones and the server do not change.
- Shared base: one left edge, one back link, forms and details up to `max-w-3xl`, content-sized buttons, centred dialogs.
- Puesto in two columns: search and products on the left; sale, customer and charge always visible on the right.
- Caja, Movimientos, Ventas and Cajas: the list on the left; actions, totals or filters on the right. Rows line up as a table from 1280 px.

## Checklist (ticked only with observed proof under Evidence)
- [x] Shared base
- [x] Puesto in two columns
- [x] Caja, Movimientos, Ventas and Cajas
- [x] Phone unchanged
- [x] Published and checked in production

## Evidence
- Web 244/244, types, lint and build clean. No existing test changed; six added in `web/src/features/sales/PuestoScreen.test.tsx`, "search on desktop".
- Local build with real data, every write blocked, none attempted. Widths 1024, 1366, 1440 and 1920: no horizontal overflow, and "Cobrar" on screen with one product in the sale, also with split payment.
- Phone at 375 px against a build of the previous commit: same page heights and same pixels, except a 1/255 colour rounding in Deudas. Compared before the review fixes below, which only act on desktop.
- Dark theme (Puesto, Caja, Movimientos) and closed cash (simulated) seen at 1440 px.
- Independent review: nothing blocking. Fixed: the search takes the focus back after a charge or a service, a held Enter does nothing, and the WhatsApp button no longer spills out at 1024 px.
- Published on 2026-12-23 with the owner's yes (`8350173`), server first and then web. Production with the test user, every write blocked, none attempted: twelve screens at 1440 and 375 px without errors or horizontal overflow, one left edge (304 px) on desktop, focus in the search, Enter adds the product, "Cobrar" on screen.

## Notes
- On desktop the Puesto lists the first products and services before typing, starts with the focus in the search, and Enter does what the first enabled "Agregar" does.
- The back link of the cash screens now has the press effect of the others, on phones too.
- Desktop is decided when the Puesto opens: widening the window later does not show the starting list until the screen is opened again.
- In Ventas, Cajas and the session detail, Tab follows the phone order, not the desktop columns.
- With split payment on a 768 px high window, the customer card needs a scroll inside the panel.
- Not checked: Firefox, Safari and the Empresas screen.

## Next
Nothing pending.
