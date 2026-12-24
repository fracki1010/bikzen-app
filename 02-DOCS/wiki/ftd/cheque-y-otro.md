---
author: claude
branch: main
status: in-progress
---

# Cheque and "Otro" in the Puesto (BIKZEN-2)

## Intent
BIKZEN-2: the Puesto must offer cash, transfer, Mercado Pago, cheque and "otro". The owner approved the cash rule on 2026-12-24.

## Rule
Both work like transfer and Mercado Pago:
- They never count as drawer cash. A cheque sits in the drawer, but it is not cash.
- Caja shows each one under "Cobrado por otros medios". Counting them at closing is optional.
- Movimientos and Ventas show them by name and add them to the totals.

## Scope
- Stored as `check` and `other`. One payment or a split one, for a sale, a debt or both together.
- A debt charged alone at the Puesto uses the customer payment route, so that route accepts them too.
- Out: bank, number or date of the cheque, a note for "otro", and offering them in Deudas or when charging a job.

## Checklist (ticked only with observed proof under Evidence)
- [x] Server and web
- [ ] Published and checked in production

## Evidence
- New tests failed before the change. After it: functions 290/290 on the emulator, web 248/248, types, lint and build clean.
- Old assertions that listed exactly two methods, or four options, now list the new ones too. Nothing else changed in them.
- Independent review: no defects.
- Local build with real data, sample amounts for the new methods, every write blocked, none attempted: Puesto, Caja, closing and Ventas on desktop and phone, no horizontal overflow. "Cobrar" stays in view at 1366 × 768 with a product in the cart.

## Next step
Publish with the owner's yes: the server first, then the web. A new web on the old server would refuse these payments.
