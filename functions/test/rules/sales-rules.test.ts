import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";

const RULES_PATH = resolve(__dirname, "../../../firestore.rules");

// Separate emulator project so the other rules suites do not clear this one.
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-bikzen-sales-rules",
    firestore: { rules: readFileSync(RULES_PATH, "utf8") },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

describe("counter sales", () => {
  it("only the admin of the tenant reads counter sales; staff and other tenants cannot", async () => {
    const admin = env.authenticatedContext("admin", { tenantId: "t1", role: "admin" }).firestore();
    const staff = env.authenticatedContext("staff", { tenantId: "t1", role: "staff" }).firestore();
    const other = env.authenticatedContext("other", { tenantId: "t2", role: "admin" }).firestore();

    await assertSucceeds(admin.doc("tenants/t1/sales/s1").set({ totalCents: 900 }));
    await assertSucceeds(admin.doc("tenants/t1/sales/s1").get());
    await assertFails(staff.doc("tenants/t1/sales/s1").get());
    await assertFails(staff.doc("tenants/t1/sales/s2").set({ totalCents: 1 }));
    await assertFails(other.doc("tenants/t1/sales/s1").get());
  });

  it("cash sessions are admin only, like sales", async () => {
    const admin = env.authenticatedContext("admin", { tenantId: "t1", role: "admin" }).firestore();
    const staff = env.authenticatedContext("staff", { tenantId: "t1", role: "staff" }).firestore();
    await assertSucceeds(admin.doc("tenants/t1/cashSessions/c1").set({ status: "open" }));
    await assertFails(staff.doc("tenants/t1/cashSessions/c1").get());
    await assertFails(staff.doc("tenants/t1/cashSessions/c2").set({ status: "open" }));
    await assertSucceeds(admin.doc("tenants/t1/cashMovements/m1").set({ amountCents: 100 }));
    await assertFails(staff.doc("tenants/t1/cashMovements/m1").get());
  });

  it("customer payments are admin only", async () => {
    const admin = env.authenticatedContext("admin", { tenantId: "t1", role: "admin" }).firestore();
    const staff = env.authenticatedContext("staff", { tenantId: "t1", role: "staff" }).firestore();
    const other = env.authenticatedContext("other", { tenantId: "t2", role: "admin" }).firestore();
    await assertSucceeds(admin.doc("tenants/t1/customerPayments/p1").set({ amountCents: 100 }));
    await assertSucceeds(admin.doc("tenants/t1/customerPayments/p1").get());
    await assertFails(staff.doc("tenants/t1/customerPayments/p1").get());
    await assertFails(staff.doc("tenants/t1/customerPayments/p2").set({ amountCents: 1 }));
    await assertFails(other.doc("tenants/t1/customerPayments/p1").get());
  });

  it("photo records are readable by the company and never writable by clients", async () => {
    const staff = env.authenticatedContext("staff", { tenantId: "t1", role: "staff" }).firestore();
    const other = env.authenticatedContext("other", { tenantId: "t2", role: "admin" }).firestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc("tenants/t1/photos/p1").set({ publicId: "bikzen/t1/p1" });
    });
    await assertSucceeds(staff.doc("tenants/t1/photos/p1").get());
    await assertFails(other.doc("tenants/t1/photos/p1").get());
    await assertFails(staff.doc("tenants/t1/photos/p2").set({ publicId: "bikzen/t1/p2" }));
  });
});
