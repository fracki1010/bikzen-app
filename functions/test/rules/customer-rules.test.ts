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

// Separate emulator project: the other rules suite clears its own project in parallel.
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-bikzen-customer-rules",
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
    await db.doc("tenants/t1/customers/c1").set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true });
    await db.doc("tenants/t1/bikes/b1").set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: "blue" });
    await db.doc("tenants/t1/jobs/j1").set({ bikeId: "b1", customerId: "c1", date: "2026-12-01", lines: [], totalSaleCents: 5600 });
    await db.doc("tenants/t1/jobCosting/j1").set({ lines: [], totalCostCents: 4000, totalProfitCents: 1600 });
  });
});

const admin = (tenantId: string) => ({ tenantId, role: "admin" });
const staff = (tenantId: string) => ({ tenantId, role: "staff" });

describe("customers and bikes", () => {
  it("staff of the tenant reads and creates customers and bikes", async () => {
    const db = env.authenticatedContext("staff-u", staff("t1")).firestore();
    await assertSucceeds(db.doc("tenants/t1/customers/c1").get());
    await assertSucceeds(db.doc("tenants/t1/customers/c2").set({ name: "Luis", nameLower: "luis", phone: "3519999999", active: true }));
    await assertSucceeds(db.doc("tenants/t1/bikes/b2").set({ customerId: "c2", brand: "Venzo", model: "Urban", identifier: "red" }));
  });

  it("another tenant cannot read or write customers and bikes (AC6)", async () => {
    const db = env.authenticatedContext("other-u", admin("t2")).firestore();
    await assertFails(db.doc("tenants/t1/customers/c1").get());
    await assertFails(db.doc("tenants/t1/bikes/b1").get());
    await assertFails(db.doc("tenants/t1/customers/c1").update({ name: "Hacked" }));
  });

  it("unauthenticated access is denied (AC6)", async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(db.doc("tenants/t1/customers/c1").get());
  });
});

describe("jobs and job costing", () => {
  it("staff of the tenant reads and creates jobs (spec assumption)", async () => {
    const db = env.authenticatedContext("staff-u", staff("t1")).firestore();
    await assertSucceeds(db.doc("tenants/t1/jobs/j1").get());
    await assertSucceeds(db.doc("tenants/t1/jobs/j2").set({ bikeId: "b1", customerId: "c1", date: "2026-12-10", lines: [], totalSaleCents: 1100 }));
  });

  it("staff cannot read job costing (AC7)", async () => {
    const db = env.authenticatedContext("staff-u", staff("t1")).firestore();
    await assertFails(db.doc("tenants/t1/jobCosting/j1").get());
  });

  it("admin of the tenant reads job costing (AC1)", async () => {
    const db = env.authenticatedContext("admin-u", admin("t1")).firestore();
    await assertSucceeds(db.doc("tenants/t1/jobCosting/j1").get());
  });

  it("another tenant cannot read jobs or job costing (AC6)", async () => {
    const db = env.authenticatedContext("other-u", admin("t2")).firestore();
    await assertFails(db.doc("tenants/t1/jobs/j1").get());
    await assertFails(db.doc("tenants/t1/jobCosting/j1").get());
  });
});
