---
author: claude
branch: main
status: done
---

# The counter search finds catalog services

## Intent
Reported by the owner on 2026-12-23: a service that already exists does not appear when searching in the Puesto.

## Cause
The search box says "Buscar repuesto o servicio", but the screen only searched the supplies with a sale price. It never asked for the catalog services.

## Scope
- Active catalog services appear in the results, with their price. Accents and capitals do not matter, for supplies too.
- "Agregar" opens the quick service form filled in with the name, the price and the supplies of the recipe. The existing form checks the stock before adding it to the sale.
- The server does not change.

## Checklist (ticked only with observed proof under Evidence)
- [x] Services in the results
- [x] Name, price and recipe carried to the sale
- [x] Published and checked in production, read only

## Evidence
- `web/src/features/sales/PuestoScreen.test.tsx`, "catalog services".
- Local build at 375 px with real data, every write blocked: "Servicio Prueba" appears and is ready to add with half a unit of its supply. Checked before the two review fixes below.
- Independent review. Fixed: a recipe supply missing from the list blocked the form without a word, and a chosen service that was not added stayed in the quick service form. Dismissed: staff without the recipe, because the counter and the sales API are admin only.
- Published on 2026-12-23 with the owner's yes (`2fd2fd9`, web only). Production at 375 px, every write blocked: "Servicio Prueba" is found, the form opens with its price and supply, and closing it leaves the quick service form empty. No errors, nothing charged.

## Notes
- The test mocks of the counter answered the supply list to any address. They now answer an empty list for `/api/services`.
- A service with price 0 opens with 0,00 and cannot be added until a price is typed. A service name over 200 characters is refused by the server when charging.

## Next
Nothing pending.
