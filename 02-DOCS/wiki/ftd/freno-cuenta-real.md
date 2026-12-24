---
author: claude
branch: main
status: in-progress
---

# Automated tests never run in the real shop

## Intent
Approved by the owner on 2026-12-24: the `bikzen` account is the real business, so the automated browser tests must stop as soon as they enter it.

## Scope
- `login()` in `web/e2e/helpers.ts`, used by every browser test, reads the shop from the sign-in response and stops if it is `bikzen` or if it cannot tell.
- The app and its data do not change.
- Out of scope: creating the test shop, moving the test user and deleting old test data.

## Consequence
The browser tests cannot run until `web/e2e/.env` has a user from a test shop. That shop also needs the product, customer and open cash session the tests expect.

## Checklist (ticked only with observed proof under Evidence)
- [x] The tests stop in `bikzen`
- [x] The tests continue in another shop
- [ ] Test shop created by the owner and its user set in `web/e2e/.env`

## Evidence
- The new unit test failed before the guard existed. After: web 254/254, types and lint clean.
- Production sign-in with the current test user, every data call blocked: stopped with the real-shop message, 0 data calls attempted.
- Independent review: no defects; all 12 browser test files go through `login()`.
- Same sign-in with a simulated shop name: `login()` finished normally.

## Next step
The owner creates "Bikzen Pruebas" in the Empresas screen and sets its user in `web/e2e/.env`.
