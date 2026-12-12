---
type: worklog
title: Dark mode, per-service supply usage and stock adjustment reasons
description: Added a theme choice with dark palette, recorded how much of each supply every service used, and showed the stock adjustment reason in history. Deployed to production.
timestamp: 2026-12-12T23:35:00Z
topic: inventory
status: unprocessed
sources: []
---

# Worklog: 2026-12-12

## What we did

- Dark mode: palette in `web/src/index.css` (`:root[data-theme="dark"]` and `prefers-color-scheme` fallback). Theme choice (Sistema / Claro / Oscuro) on the profile screen, stored in `localStorage` under `bikzen-theme`. Commit `4c3e5cb`.
- Per-service supply usage: when registering a job, admins can type the real quantity each service used per supply (blank = recipe amount). Usage is stored per movement (`serviceId`, `jobId`) and the job cost is recalculated from the difference against the recipe. Commit `8368f4b`.
- Supply detail: "Usado en" section lists bikes and services that consumed the supply, with quantities. Stock history shows the adjustment reason (Conteo de stock, Rotura, Vencido, Otro).
- Deployed to production: hosting and functions (`npx firebase deploy --only functions,hosting --project bikzen`).

## Why

- Users asked for a way to record how much of a supply one service used (example: "si pongo 4 que se divida"), instead of only the recipe amount.
- Decision: usage inputs are admin-only, because the recipe comes back only to admins. Staff jobs use the recipe amount.
- Decision: historical jobs keep their original cost; only new registrations use the typed quantities.
- Decision: the job cost is recalculated with the real quantity (user chose "Sí, recalcular").

## Files touched

- `web/src/index.css` — dark palette tokens.
- `web/src/lib/theme.ts` (new) and `web/src/lib/theme.test.ts` (new) — theme storage and apply.
- `web/src/main.tsx` — applies the saved theme before the query client.
- `web/src/features/profile/ProfilePage.tsx` — theme selector (radio group).
- `web/src/features/customers/JobForm.tsx` — "Insumos usados" inputs per service and supply, admin only.
- `web/src/features/inventory/SupplyDetail.tsx` and `SupplyDetail.test.tsx` — usage section, adjustment reason labels.
- `functions/src/repositories/jobRepository.ts` — usage overrides, validation (service must be in the job, supply must be in its recipe), per-service cost delta, movements with `serviceId`.
- `functions/src/routes/bikes.ts` — parses `usage` in job requests.
- `functions/src/repositories/inventoryRepository.ts` — `listSupplyUsage`.
- `functions/src/routes/supplies.ts` — `GET /supplies/:id/usage` (admin).
- `functions/test/integration/job-repository.test.ts` — two tests: override cost and stock, and rejection of a supply outside the recipe.

## Outcome

Shipped and verified locally; deployed.

- `scripts/verify.sh` exit 0 on HEAD `8368f4b`: shared 7/7, functions 113/113 (emulators), web 109/109, web build.
- Production: `bikzen.web.app` serves `assets/index-B9tbIypC.js` and `assets/index-D7tuxUVb.css`; the bundle contains the new labels; `/api/supplies` returns 401 without a session.

## Not verified

- Dark mode and "Insumos usados" were not checked signed-in in production; the browser pane shows the sign-in page.
- Commits `4c3e5cb` and `8368f4b` were pushed to `origin/main` on request (`335e9bf..8368f4b`).

## Open questions / next

- Clientes duplicados en producción ("Leo Messi"): the user resolves them.
- Inactive customers in Clientes: open decision.
- Bundle warning: main chunk is 508.56 kB (gzip 143 kB); code splitting not done.
- Catálogo, Clientes and Stock are not an exact port of the Stitch designs.

## Commands

- `bash scripts/verify.sh` — exit 0; shared 7 passed, functions 113 passed, web 109 passed, build OK.
- `npx firebase deploy --only functions,hosting --project bikzen` — functions `api(us-central1)` and hosting released.
- `git push origin main` — `335e9bf..8368f4b`.
