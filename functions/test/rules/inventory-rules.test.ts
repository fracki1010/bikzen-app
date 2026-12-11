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

// Separate emulator project: other rules suites clear their own project in parallel.
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-bikzen-inventory-rules",
    firestore: { rules: readFileSync(RULES_PATH, "utf8") },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc("tenants/t1/supplies/p1").set({ name: "Chain", unit: "unit", unitCostCents: 150, stockQuantity: 10 });
    await db.doc("tenants/t1/supplyMovements/m1").set({ supplyId: "p1", type: "purchase", quantity: 10, unitCostCents: 150 });
  });
});

const admin = (tenantId: string) => ({ tenantId, role: "admin" });
const staff = (tenantId: string) => ({ tenantId, role: "staff" });

describe("supply movements", () => {
  it("admin of the tenant reads movements (AC: movement history)", async () => {
    const db = env.authenticatedContext("admin-u", admin("t1")).firestore();
    await assertSucceeds(db.doc("tenants/t1/supplyMovements/m1").get());
  });

  it("staff cannot read or write movements (AC: staff cannot buy or adjust)", async () => {
    const db = env.authenticatedContext("staff-u", staff("t1")).firestore();
    await assertFails(db.doc("tenants/t1/supplyMovements/m1").get());
    await assertFails(db.doc("tenants/t1/supplyMovements/m2").set({ supplyId: "p1", type: "adjustment", quantity: 5 }));
  });

  it("another tenant cannot read movements (AC: tenant isolation)", async () => {
    const db = env.authenticatedContext("other-u", admin("t2")).firestore();
    await assertFails(db.doc("tenants/t1/supplyMovements/m1").get());
  });
});
