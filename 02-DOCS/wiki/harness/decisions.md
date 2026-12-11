# Harness decisions

- Accepted plan `764b9f91b1101082389067b7ee3c04c87e954a90c01e9e190bad4deaef388bf1`.
- Project kind: software.
- SDD: selected.
- Money is stored in integer cents; default margin is 10%; sale = cost + round(cost × margin / 100).
- Job registration runs in one Firestore transaction: stock is checked before any write, and insufficient stock returns 409.
- Roles and tenant come only from Firebase custom claims (`tenantId`, `role`); the client never chooses them. Claims are assigned with `scripts/set-user-claims.mjs`.
- Firebase web SDK upgraded to 13.5.0 to clear high-severity advisories; production audit is clean, development-only findings remain.
- Firebase web config lives in `web/.env.local`, which is git-ignored.
