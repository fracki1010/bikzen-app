---
author: claude
branch: main
status: done
---

# Minimum stock, "Agotado", repeated names and open units (BIKZEN-3, 4, 5, 9, 10)

## Intent
Approved by the owner on 2026-12-23: know what is running out, stop repeated names, and read the stock as it looks on the shelf.

## Scope
- Minimum stock: optional, on creation and on the supply's page. Creation no longer asks for opening stock: a supply starts at 0 and is loaded with a purchase or an adjustment.
- "Agotado" replaces "0 u." in the list, the supply's page and the Puesto.
- Two supplies cannot share a name. Capitals, accents and extra spaces do not count. The server checks it in the transaction that writes the name. Repeats that already exist stay and can be edited.
- "Poco stock (n)" in Stock lists the supplies at or below their minimum. Without a minimum, never.
- Whole units: "1 u. · abierta: usada en 1 de 40 bicis" instead of "1,968 u.". It needs the new optional number of bikes one unit serves (`bikesPerUnit`); without it, "1 u. + una abierta".
- Out of scope: the warning right after a sale, deleting the test repeats, renaming a supply from the app.

## Checklist (ticked only with observed proof under Evidence)
- [x] Server: minimum, bikes per unit, repeated names
- [x] Stock list, supply page, creation and Puesto
- [x] Published and checked in production: server first, then web

## Evidence
- `functions/test/contract/supplies-api.test.ts`: values, limits, repeated names, and three equal requests at once store one. Functions 289/289 on the emulator.
- Web 238/238, lint, types and build clean.
- Local build at 375 px with real supplies and every write blocked. The new fields were simulated on one supply, because the published server does not have them.
- Independent review: nothing blocking. Fixed: the disabled button in the Puesto now says why to a screen reader.
- Published on 2026-12-23 with the owner's yes (`8350173`), server first and then web. Production with the test user, every write blocked, none attempted: the supplies come with the two new fields; "Agotado", "Poco stock (0)" and "7 u. + una abierta" show in Stock. Saving a minimum and a repeated name were not tried in production.

## Notes
- The stock is still stored in decimals. Movements, usage and the quantities of a service keep showing them.
- The bikes already done are approximate when services spend different amounts.
- Changed tests: the full supply shape has two more fields; the opening stock field and the "Sin stock" filter are gone.
- The supply page was 70 px wider than the phone screen, also in production. Fixed here.
- The question about bikes in the service recipe still fills only that recipe. It does not read or save the supply's number.

## Next
Load the minimum and the bikes per unit on the existing supplies.
