# Worklog: 2026-12-10

## Done
- Service catalog, customer registry with bikes and job history, and inventory (purchases, adjustments, stock discount per job) are implemented and tested.
- Web is wired to Firebase Auth with role-based navigation (admin sees Stock, staff does not).
- Customer panel shows job history per selected bike and mounts the job form for that bike.
- Customer PATCH endpoint has contract tests.
- Firebase web SDK upgraded to 13.5.0.
- `scripts/set-user-claims.mjs` assigns tenant and role claims to an existing Auth user.

## Verified
- `scripts/verify.sh` exit 0: shared 4 tests, functions 69, web 28, plus the web build.

## Pending
- Real login: run the claims script with a service account key, then sign in from the app.
- Deploy: `firebase deploy` not run yet.
- Development-only npm advisories (firebase-tools, rules-unit-testing).
- Test for the history refresh after saving a job.
- Stitch redesign for a modern, native-feeling PWA.
