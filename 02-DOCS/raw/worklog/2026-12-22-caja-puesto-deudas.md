# 2026-12-22: Cash detail, quick service, debts and cancellations

- Built BIKZEN-14, 15 and 16 and sale cancellation (`6fd57c5` to `f89bf05`). Production runs `59bcb8a`.
- Production tests with the test user found one defect: the Puesto could not charge a debt alone. Fixed.
- The review of that fix found another one: the payments route accepted more than what was owed. Three simultaneous payments were all stored on the emulator. Fixed.
- Closing: [verification](../../wiki/sdd/verifications/bikzen-caja-puesto-deudas-2026-12-22.md). Decisions: [decisions](../../wiki/harness/decisions.md).
- `f89bf05` published on 2026-12-23. Charging debts by amount confirmed by the owner. Operations per payment method in `e8329e1`. Published on 2026-12-23. Lint added. Pending: close a real cash session in the browser.
