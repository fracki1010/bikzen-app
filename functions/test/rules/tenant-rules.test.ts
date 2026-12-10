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

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-bikzen",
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
    await db.doc("tenants/t1/services/s1").set({ name: "Service", active: true, salePriceCents: 5600 });
    await db.doc("tenants/t1/serviceCosting/s1").set({ costCents: 4000, profitCents: 1600 });
    await db.doc("tenants/t1/supplies/p1").set({ name: "Chain", unit: "unit", unitCostCents: 1500, stockQuantity: 3 });
  });
});

const admin = (tenantId: string) => ({ tenantId, role: "admin" });
const staff = (tenantId: string) => ({ tenantId, role: "staff" });

describe("Firestore rules: tenant isolation and role access", () => {
  it("admin of the tenant reads serviceCosting (AC1, AC7)", async () => {
    const db = env.authenticatedContext("admin-u", admin("t1")).firestore();
    await assertSucceeds(db.doc("tenants/t1/serviceCosting/s1").get());
  });

  it("staff of the tenant cannot read serviceCosting (AC7)", async () => {
    const db = env.authenticatedContext("staff-u", staff("t1")).firestore();
    await assertFails(db.doc("tenants/t1/serviceCosting/s1").get());
  });

  it("staff of the tenant cannot read supplies (AC7)", async () => {
    const db = env.authenticatedContext("staff-u", staff("t1")).firestore();
    await assertFails(db.doc("tenants/t1/supplies/p1").get());
  });

  it("staff of the tenant can read services (AC7)", async () => {
    const db = env.authenticatedContext("staff-u", staff("t1")).firestore();
    await assertSucceeds(db.doc("tenants/t1/services/s1").get());
  });

  it("user of another tenant cannot read services (AC6)", async () => {
    const db = env.authenticatedContext("other-u", admin("t2")).firestore();
    await assertFails(db.doc("tenants/t1/services/s1").get());
  });

  it("user of another tenant cannot read supplies (AC6)", async () => {
    const db = env.authenticatedContext("other-u", staff("t2")).firestore();
    await assertFails(db.doc("tenants/t1/supplies/p1").get());
  });

  it("unauthenticated reads are denied (AC6)", async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(db.doc("tenants/t1/services/s1").get());
  });
});
