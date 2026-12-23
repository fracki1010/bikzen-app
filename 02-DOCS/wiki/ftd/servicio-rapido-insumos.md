---
author: claude
branch: main
status: done
---

# Supplies used in a quick service (BIKZEN-15)

## Intent
Record what a quick service spends, in milliliters or grams, without working out fractions. Approved by the owner on 2026-12-23.

## Scope
- Quick service form: optional "Insumos usados". Each one shows what is left and its cost. Buttons: 5, 10 and 50 (ml, g, cm); ¼, ½ and 1 (units).
- New supply units: `l` and `kg`. Stock, purchases, cost and price stay in liters or kilos; the service takes ml or g and the app converts.
- Rules: the customer pays only the service price; the stock goes down when charging, and a sale without enough stock records nothing; cancelling gives the stock back; only administrators see the cost.
- Limits: 1 ml or 1 g at least. Existing supplies keep their unit: to use milliliters, create the product as Litro.
- Out of scope: the recipes of the catalog services, which use liters or kilos.

## Checklist (ticked only with observed proof under Evidence)
- [x] Server: used supplies leave the stock and come back when cancelled
- [x] Units Litro and Kilo
- [x] Quick service form, with quick quantities, what is left and the cost
- [x] Published and checked in production, read only
- [x] A real charge with used supplies seen in production, approved by the owner

## Evidence
- `functions/test/contract/sales-api.test.ts`, "supplies spent in a quick service".
- `web/src/features/sales/PuestoScreen.test.tsx`, "supplies used in a quick service", and `web/src/lib/units.test.ts`.
- Full run on 2026-12-23: functions 285/285, web 220/220, shared 7/7, lint, types and build clean, 0 known vulnerabilities in production dependencies.
- Local build at 375 px with real supplies plus one simulated in liters. Every write was blocked and nothing was charged.
- Independent review: nothing blocking. Fixed: the cart now discounts what the services use before warning about stock, and a supply without a quantity says so.
- Production on 2026-12-23, every write blocked: the form shows what is left and the cost, the service enters the cart with its supply, and Litro can be chosen for a new supply. No errors and nothing charged.
- Real charge in production on 2026-12-23 with the test user: a $1.00 cash service using 0.5 of "PRUEBA E2E - no vender". Stock 43, 42.5 after charging, 43 after cancelling; the expected cash went up $1.00 and came back. Sale `jAxKaqBezdz4JGJxxoZi`, cancelled. Milliliters were not charged in production: no supply in liters exists there yet.

## Notes
- A used supply is stored only as a `consumption` movement with the `saleId`. Nothing about it is copied to the sale, because staff can see service lines in the bike history.
- `functions/test/contract/supplies-api.test.ts` used `kg` as its unknown unit. It is valid now, so the test uses `gallon`.
- The Puesto stored only the supplies with a price under the shared `supplies` cache key. It now stores the full list and filters on screen.
- `PATCH /api/supplies/:id` can change the unit without converting the stock. It was already so, and no screen offers it.

## Next
Nothing pending in the code. BIKZEN-15 can be closed in Jira with the owner's yes.
