# Harness decisions

- Accepted plan `764b9f91b1101082389067b7ee3c04c87e954a90c01e9e190bad4deaef388bf1`.
- Project kind: software.
- SDD: selected.
- Money is stored in integer cents; default margin is 10%; sale = cost + round(cost × margin / 100).
- Job registration runs in one Firestore transaction: stock is checked before any write, and insufficient stock returns 409.
- Roles and tenant come only from Firebase custom claims (`tenantId`, `role`); the client never chooses them. Claims are assigned with `scripts/set-user-claims.mjs`.
- Firebase web SDK upgraded to 13.5.0 to clear high-severity advisories; production audit is clean, development-only findings remain.
- Firebase web config lives in `web/.env.local`, which is git-ignored.

## 2026-12-11: Deploy and Stitch redesign

- Web deploys are hosting-only (`npx firebase deploy --only hosting --project bikzen`); the functions predeploy vendors `shared` into `functions/vendor/`. Functions are redeployed only when backend code changes.
- Sign-in, shell and copy are in Spanish; generated artifacts (code, identifiers, comments) stay in English.
- Logo is a static SVG in `web/public/bikzen-logo.svg`, reused as favicon and in the header and sign-in screen. Replaced on 2026-12-23: see [New Bikzen logo](../ftd/logo-rueda-b.md).
- Header and bottom navigation span the full viewport width; no fixed 390 px column.
- Money input accepts a comma or a dot as decimal separator; display still uses a dot until a decision is made on Catálogo and Stock.
- Commits: conventional commits with emoji prefix, no AI attribution. `02-DOCS/wiki/sdd/` is never committed in web changes.
- Temporary emulator wiring (`firebase.emu.json`) is not committed; it was deleted after use.

## 2026-12-11: Fractional supply quantities

- Recipe lines, stock, purchases and adjustments accept decimals in the supply's unit, up to three places (`isQuantity` and `roundQuantity` in `shared`).
- A recipe line stays a single number: "1 unit yields 20 services" is entered as 0.05. No yield field was added.
- Stock is rounded to 0.001 on every write, so 14.95 + 0.05 stores exactly 15 and no binary float noise accumulates.
- Job cost is rounded to the cent once, at the end (`costCents`); money stays integer.
- Existing integer stock and recipes remain valid; no migration.

## 2026-12-11: Bicicletas tab and owner share link

- The owner link is `shareLinks/{token}` plus the bike's current `shareToken`. The token is 24 random bytes (base64url), so it cannot be guessed; regenerating deletes the previous `shareLinks` document.
- `/api/public/share/:token` is mounted before authentication and is the only public API route. It returns brand, model, identifier, services with dates and amounts, and the total. It never returns notes, costs, profit, the owner or other bikes.
- Disabling keeps the token and hides the bike; enabling the same bike brings the same link back. Only regenerating changes it.
- Staff and admin both manage the link. The link is read-only and carries no workshop data beyond the bike's own history.

## 2026-12-11: Client-facing job detail

- Two texts, two purposes: `notes` is internal and never leaves the workshop; `detail` is written for the owner, is required to be free of internal data by convention, and appears in the shared ficha under each job.
- A service has an optional base `description`. The job form prefills `detail` from the chosen services, in catalog order, and stops overwriting once the user types.
- `detail` is editable after registration through `PATCH /api/jobs/:id`. It is capped at 2000 characters; an empty value is stored as null.

## 2026-12-12: Per-service supply usage and dark mode

- Usage per service is an optional override of the recipe amount, sent with the job (`usage`). Blank means the recipe amount; a value must be positive and at most three decimals.
- Overrides are validated in the transaction: the service must be part of the job and the supply must be in that service's recipe (400 otherwise).
- Job cost changes by the difference between the typed and the recipe quantity, multiplied by the supply's unit cost at registration time. Historical jobs keep their original cost.
- Usage inputs are shown only to admins, because recipe quantities are returned only to admins. Staff register jobs with recipe amounts.
- Stock movements of type `consumption` record `serviceId` and `jobId`, so supply usage can be listed per bike and service.
- Dark mode uses CSS variables overridden under `:root[data-theme="dark"]`; the default follows the system and the choice is stored locally per browser.

## 2026-12-22: Cash detail, quick service, debts and cancellations

- Scope: only what Bikzen needs. The KAN stories (team, places, transfers, minimum stock) belong to Fint. Cash filters and export are out.
- A quick service is a sale line with no supply. It needs no customer; if a bike is chosen, it must belong to the customer of the sale. Changing the customer clears the bike.
- A debt payment is a customer payment, not a sale, and never touches stock. Partial payments settle the oldest debts first (FIFO). The owner confirmed charging by amount, without picking a single debt, on 2026-12-23.
- A debt charged with a sale is stored in the same transaction. A debt alone in the cart is stored as a customer payment.
- No debt payment can be more than what the customer owes. The server checks it inside the transaction with a lock on the customer, so advance payments cannot be recorded.
- Every record that moves cash stores its user, taken from the token. Older records show no user.
- Cancelling a sale (approved by the owner): only in the open session, with a reason. The sale is kept and a cash "out" is added when it was paid in cash. An account sale already paid in part is refused, a debt payment charged with the sale is kept, and a cancelled job charge can be charged again.
- The emulator suite runs with a 60 s limit per test. Publishing stops at the first failure, Functions before hosting.

## 2026-12-23: Lint with oxlint

- `npm run lint` runs oxlint with its correctness rules, the React hook rules and basic accessibility rules. `scripts/verify.sh` runs it first.
- ESLint was not used: typescript-eslint does not support TypeScript 7 yet (it needs a version below 6.1).
- Test style rules and "prefer a tag over a role" are off. Deliberate exceptions are disabled on their own line, with the reason.

## 2026-12-23: Sales list

- Approved by the owner: a cancelled sale is shown and does not add, an account sale adds as sold, a split sale adds only the part of the chosen method, and debt payments are not listed.
- The server returns every sale of the period (at most 366 days) and the browser filters and adds. No Firestore index is needed.

## 2026-12-23: Closing by payment method

- Approved by the owner: cash is always counted; transfer and Mercado Pago are optional and stay "Sin verificar" when empty; "A cuenta" is left out; the main difference is cash only; a closed session cannot be changed.
- The origin of a movement is worked out from its kind. Only debt payments store it. Older records are not filled in.

## 2026-12-23: Supplies used in a quick service

- Approved by the owner: the customer pays only the service price; the stock goes down when charging; without enough stock nothing is charged; cancelling gives it back; only administrators see the cost.
- Units Litro and Kilo keep stock and cost in liters or kilos. Costs are whole cents per unit, so a cost per milliliter would round badly.
