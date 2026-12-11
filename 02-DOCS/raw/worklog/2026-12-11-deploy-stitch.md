# Worklog: 2026-12-11

## Done
- Stitch redesign implemented across catalog, customers and stock: bottom navigation, Spanish copy and the new shell.
- Commit `1751890` (restyle with bottom navigation) pushed earlier in the day.
- Commit `8a1e562` pushed to `origin/main`: Spanish sign-in with primary teal button, Bikzen logo (`web/public/bikzen-logo.svg`) in the header, sign-in and favicon, full-width header and bottom bar, comma decimal input (`parseMoneyToCents`), customer empty-state notices, stock forms usable without supplies, primary-colored search clear icon.
- Hosting deployed with `npx firebase deploy --only hosting --project bikzen`. Functions unchanged.
- Earlier in the work: `shared` vendored into `functions` so Cloud Functions can deploy (commit `3fab611`).

## Verified
- `scripts/verify.sh` exit 0: shared 4 tests, functions 85 (contract tests on emulators), web 62, plus the web build.
- bikzen.web.app serves `assets/index-BJBVecVb.js`, the same hash as the local `web/dist/index.html`.
- `https://bikzen.web.app/api/health` returns `{"ok":true}`; `/bikzen-logo.svg` returns 200 `image/svg+xml`.
- Login page checked in the browser at 375 px and desktop widths.

## Not verified
- Search clear icon color, customer and stock empty notices, and the comma input were covered by tests only, not checked visually in production.

## Pending
- Money display in Catálogo and Stock still uses a dot (`formatCents`); only input accepts a comma.
- Clientes shows a search prompt in idle state because the backend has no full customer list.
- "Stock bajo" tag and the Stitch "Cliente guardado" toast are not implemented (no data or navigation design yet).
- Old `/stock/:id/purchase` and `/stock/:id/adjust` pages are untouched.
- Detail screens (services, bikes, jobs) still have English copy.
- `02-DOCS/wiki/sdd/` is still untracked; it was intentionally not committed.
