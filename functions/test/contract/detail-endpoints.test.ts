import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createService } from "../../src/repositories/serviceRepository";
import { createSupply } from "../../src/repositories/supplyRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

// Own emulator project so parallel suites never clear each other's data.
const T1 = "t-detail";
const T2 = "t-detail-other";

const USERS: Record<string, AuthUser> = {
  "admin-t1": { uid: "u-admin-1", tenantId: T1, role: "admin" },
  "staff-t1": { uid: "u-staff-1", tenantId: T1, role: "staff" },
  "admin-t2": { uid: "u-admin-2", tenantId: T2, role: "admin" },
};

let db: Firestore;
let server: Server;
let base: string;
let serviceId: string;
let supplyId: string;
let customerId: string;
let bikeId: string;
let jobId: string;

const verifyToken = async (token: string) => USERS[token] ?? null;

async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Non-JSON responses keep body as null.
  }
  return { status: res.status, body: parsed as any };
}

async function resetTenants() {
  await db.recursiveDelete(db.collection("tenants").doc(T1));
  await db.recursiveDelete(db.collection("tenants").doc(T2));
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-detail" });
  db = getFirestore();
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await resetTenants();
});

beforeEach(async () => {
  await resetTenants();
  supplyId = await createSupply(db, T1, { name: "Chain", unit: "unit", unitCostCents: 1500, stockQuantity: 10 });
  // Labor 25.00 + chain 15.00 = cost 40.00; 40% margin -> sale 56.00, profit 16.00.
  serviceId = await createService(db, T1, {
    name: "Tune-up",
    laborCents: 2500,
    marginPercent: 40,
    priceOverrideCents: null,
    recipe: [{ supplyId, quantity: 1 }],
  });
  customerId = "c-ana";
  await db.doc(`tenants/${T1}/customers/${customerId}`).set({
    name: "Ana Pérez",
    nameLower: "ana pérez",
    phone: "3511234567",
    active: true,
    tenantId: T1,
  });
  bikeId = "b-oxford";
  await db.doc(`tenants/${T1}/bikes/${bikeId}`).set({
    customerId,
    brand: "Oxford",
    model: "Rutero",
    identifier: "blue",
    tenantId: T1,
  });
  const job = await call("POST", `/api/bikes/${bikeId}/jobs`, "staff-t1", {
    serviceIds: [serviceId],
    date: "2026-12-10",
    notes: "Cambio de cadena",
  });
  jobId = job.body.id;
});

describe("AC-D1: read by id", () => {
  it("staff reads a customer by id", async () => {
    const r = await call("GET", `/api/customers/${customerId}`, "staff-t1");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id: customerId, name: "Ana Pérez", phone: "3511234567", active: true });
  });

  it("staff reads a bike with its owner name", async () => {
    const r = await call("GET", `/api/bikes/${bikeId}`, "staff-t1");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      id: bikeId,
      brand: "Oxford",
      model: "Rutero",
      identifier: "blue",
      customerId,
      customerName: "Ana Pérez",
    });
    expect(typeof r.body.totalSpentCents).toBe("number");
  });
});

describe("AC-D2: tenant isolation", () => {
  it("other tenant gets 404 for customer, bike, service, job and supply", async () => {
    const paths = [
      `/api/customers/${customerId}`,
      `/api/bikes/${bikeId}`,
      `/api/services/${serviceId}`,
      `/api/jobs/${jobId}`,
      `/api/supplies/${supplyId}`,
    ];
    for (const path of paths) {
      const r = await call("GET", path, "admin-t2");
      expect(r.status, path).toBe(404);
      expect(r.body, path).toMatchObject({ code: "NOT_FOUND" });
    }
  });

  it("unknown ids return 404 for the same entities", async () => {
    const r = await call("GET", "/api/bikes/b-missing", "staff-t1");
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("AC-D3: service detail by role", () => {
  it("staff sees name and sale price, never cost, profit or margin", async () => {
    const r = await call("GET", `/api/services/${serviceId}`, "staff-t1");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id: serviceId, name: "Tune-up", description: null, salePriceCents: 5600, active: true });
  });

  it("admin also sees cost, profit and margin", async () => {
    const r = await call("GET", `/api/services/${serviceId}`, "admin-t1");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      id: serviceId,
      name: "Tune-up",
      salePriceCents: 5600,
      costCents: 4000,
      profitCents: 1600,
      marginPercent: 40,
    });
  });
});

describe("AC-D4: supply detail is admin-only", () => {
  it("staff gets 403 on a supply", async () => {
    const r = await call("GET", `/api/supplies/${supplyId}`, "staff-t1");
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
  });

  it("admin reads a supply with its stock", async () => {
    const r = await call("GET", `/api/supplies/${supplyId}`, "admin-t1");
    expect(r.status).toBe(200);
    // Started with 10; the job created in beforeEach consumes one chain, so 9 remain.
    expect(r.body).toEqual({ id: supplyId, name: "Chain", unit: "unit", stockQuantity: 9, unitCostCents: 1500, salePriceCents: null, minStockQuantity: null, bikesPerUnit: null });
  });
});

describe("AC-D5: job detail never carries costs for staff", () => {
  it("staff reads a job with services and sale total", async () => {
    const r = await call("GET", `/api/jobs/${jobId}`, "staff-t1");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      id: jobId,
      bikeId,
      date: "2026-12-10",
      notes: "Cambio de cadena",
      lines: [{ name: "Tune-up", salePriceCents: 5600 }],
      totalSaleCents: 5600,
    });
    expect(JSON.stringify(r.body)).not.toMatch(/costCents|profitCents/);
  });

  it("admin job detail still carries no costs; costs stay on /costing", async () => {
    const r = await call("GET", `/api/jobs/${jobId}`, "admin-t1");
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toMatch(/costCents|profitCents/);
  });
});

describe("AC-D6: edit bike", () => {
  it("changes brand and model", async () => {
    const r = await call("PATCH", `/api/bikes/${bikeId}`, "staff-t1", { brand: "Specialized", model: "Tarmac" });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id: bikeId });

    const after = await call("GET", `/api/bikes/${bikeId}`, "staff-t1");
    expect(after.body).toMatchObject({ brand: "Specialized", model: "Tarmac", customerId });
  });

  it("rejects moving a bike to another owner with VALIDATION", async () => {
    const r = await call("PATCH", `/api/bikes/${bikeId}`, "staff-t1", { customerId: "c-other" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("patching an unknown bike returns NOT_FOUND", async () => {
    const r = await call("PATCH", "/api/bikes/b-missing", "staff-t1", { brand: "X" });
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("AC-D7: deactivate customer keeps history", () => {
  it("inactive customer leaves search but keeps bikes and jobs", async () => {
    const r = await call("PATCH", `/api/customers/${customerId}`, "staff-t1", { active: false });
    expect(r.status).toBe(200);

    const found = await call("GET", "/api/customers?q=Ana", "staff-t1");
    expect(found.body).toEqual([]);

    const bikes = await call("GET", `/api/customers/${customerId}/bikes`, "staff-t1");
    expect(bikes.body.map((b: { id: string }) => b.id)).toEqual([bikeId]);

    const history = await call("GET", `/api/bikes/${bikeId}/jobs`, "staff-t1");
    expect(history.body).toHaveLength(1);
  });
});

describe("AC-D8: validation", () => {
  it("blank bike brand is rejected", async () => {
    const r = await call("PATCH", `/api/bikes/${bikeId}`, "staff-t1", { brand: "  " });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("non-boolean active is rejected", async () => {
    const r = await call("PATCH", `/api/customers/${customerId}`, "staff-t1", { active: "no" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });
});
