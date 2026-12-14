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

// Emulator project separate from the other contract suites.
const T1 = "t-customers";
const T2 = "t-customers-other";

const USERS: Record<string, AuthUser> = {
  "admin-t1": { uid: "u-admin-1", tenantId: T1, role: "admin" },
  "staff-t1": { uid: "u-staff-1", tenantId: T1, role: "staff" },
  "admin-t2": { uid: "u-admin-2", tenantId: T2, role: "admin" },
};

let db: Firestore;
let server: Server;
let base: string;
let serviceId: string;
let customerId: string;
let bikeId: string;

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
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-customers" });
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
  const supplyId = await createSupply(db, T1, { name: "Chain", unit: "unit", unitCostCents: 1500, stockQuantity: 10 });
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
});

describe("customers", () => {
  it("staff creates a customer and finds it by name prefix", async () => {
    const created = await call("POST", "/api/customers", "staff-t1", { name: "Luis Gómez", phone: "3519999999" });
    expect(created.status).toBe(201);

    const found = await call("GET", "/api/customers?q=Luis", "staff-t1");
    expect(found.status).toBe(200);
    expect(found.body).toEqual([{ id: created.body.id, name: "Luis Gómez", phone: "3519999999", active: true }]);
  });

  it("finds a customer by exact phone, ignoring separators", async () => {
    const r = await call("GET", "/api/customers?q=351-123-4567", "staff-t1");
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ id: customerId, name: "Ana Pérez", phone: "3511234567", active: true }]);
  });

  it("lists every active customer when there is no query, sorted by name", async () => {
    const r = await call("GET", "/api/customers", "staff-t1");
    expect(r.status).toBe(200);
    const names = (r.body as { name: string }[]).map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "es")));
    expect(names).toContain("Ana Pérez");
  });

  it("finds a customer by a word from the middle of the name", async () => {
    await call("POST", "/api/customers", "staff-t1", { name: "Cliente Prueba", phone: "3510000000" });

    const found = await call("GET", "/api/customers?q=prueba", "staff-t1");
    expect(found.status).toBe(200);
    expect(found.body).toEqual([expect.objectContaining({ name: "Cliente Prueba", phone: "3510000000" })]);
  });

  it("rejects a customer without a name with VALIDATION", async () => {
    const r = await call("POST", "/api/customers", "staff-t1", { name: " ", phone: "3511234567" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("another tenant finds no customers (AC6)", async () => {
    const r = await call("GET", "/api/customers?q=Ana", "admin-t2");
    expect(r.status).toBe(200);
    expect(r.body).toEqual([]);
  });

  it("rejects requests without a valid token (AC6)", async () => {
    const r = await call("GET", "/api/customers?q=Ana");
    expect(r.status).toBe(401);
  });

  it("staff renames a customer and the new name is searchable", async () => {
    const r = await call("PATCH", `/api/customers/${customerId}`, "staff-t1", { name: "Ana Gómez" });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id: customerId });

    const found = await call("GET", "/api/customers?q=Ana%20G", "staff-t1");
    expect(found.body).toEqual([{ id: customerId, name: "Ana Gómez", phone: "3511234567", active: true }]);
  });

  it("rejects a patch that blanks the name with VALIDATION", async () => {
    const r = await call("PATCH", `/api/customers/${customerId}`, "staff-t1", { name: "  " });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("patching an unknown customer returns NOT_FOUND", async () => {
    const r = await call("PATCH", "/api/customers/c-missing", "staff-t1", { name: "Nadie" });
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "NOT_FOUND" });
  });

  it("another tenant cannot patch this customer (AC6)", async () => {
    const r = await call("PATCH", `/api/customers/${customerId}`, "admin-t2", { name: "Intruso" });
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "NOT_FOUND" });

    const snapshot = await db.doc(`tenants/${T1}/customers/${customerId}`).get();
    expect(snapshot.get("name")).toBe("Ana Pérez");
  });

  it("rejects a new customer whose phone belongs to an active customer, ignoring separators (DUPLICATE)", async () => {
    const r = await call("POST", "/api/customers", "staff-t1", { name: "Otra Ana", phone: "351-123-4567" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "DUPLICATE" });
  });

  it("rejects a patch that moves a customer onto another active customer's phone (DUPLICATE)", async () => {
    const other = await call("POST", "/api/customers", "staff-t1", { name: "Bruno Díaz", phone: "3510000001" });
    expect(other.status).toBe(201);

    const r = await call("PATCH", `/api/customers/${other.body.id}`, "staff-t1", { phone: "3511234567" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "DUPLICATE" });
  });

  it("frees the phone once the customer holding it is deactivated", async () => {
    const deactivated = await call("PATCH", `/api/customers/${customerId}`, "staff-t1", { active: false });
    expect(deactivated.status).toBe(200);

    const r = await call("POST", "/api/customers", "staff-t1", { name: "Nueva Ana", phone: "3511234567" });
    expect(r.status).toBe(201);
  });
});

describe("bikes", () => {
  it("creates a bike for a customer and lists it", async () => {
    const created = await call("POST", "/api/bikes", "staff-t1", {
      customerId,
      brand: "Venzo",
      model: "Urban",
      identifier: "red",
    });
    expect(created.status).toBe(201);

    const listed = await call("GET", `/api/customers/${customerId}/bikes`, "staff-t1");
    expect(listed.status).toBe(200);
    expect(listed.body.map((b: { brand: string }) => b.brand).sort()).toEqual(["Oxford", "Venzo"]);
  });

  it("another tenant cannot add a job to this bike (AC6)", async () => {
    const r = await call("POST", `/api/bikes/${bikeId}/jobs`, "admin-t2", {
      serviceIds: [serviceId],
      date: "2026-12-10",
    });
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("jobs and history", () => {
  it("staff registers a job and sees it without costs (AC7)", async () => {
    const created = await call("POST", `/api/bikes/${bikeId}/jobs`, "staff-t1", {
      serviceIds: [serviceId],
      date: "2026-12-10",
      notes: "Cambio de cadena",
    });
    expect(created.status).toBe(201);

    const history = await call("GET", `/api/bikes/${bikeId}/jobs`, "staff-t1");
    expect(history.status).toBe(200);
    expect(history.body).toHaveLength(1);
    expect(history.body[0]).toMatchObject({ date: "2026-12-10", totalSaleCents: 5600 });
    expect(history.body[0].lines).toEqual([{ name: "Tune-up", salePriceCents: 5600 }]);
    expect(JSON.stringify(history.body)).not.toMatch(/costCents|profitCents/);
  });

  it("history lists jobs newest first", async () => {
    await call("POST", `/api/bikes/${bikeId}/jobs`, "staff-t1", { serviceIds: [serviceId], date: "2026-12-01" });
    await call("POST", `/api/bikes/${bikeId}/jobs`, "staff-t1", { serviceIds: [serviceId], date: "2026-12-10" });

    const history = await call("GET", `/api/bikes/${bikeId}/jobs`, "staff-t1");
    expect(history.body.map((j: { date: string }) => j.date)).toEqual(["2026-12-10", "2026-12-01"]);
  });

  it("rejects a job with no services with VALIDATION", async () => {
    const r = await call("POST", `/api/bikes/${bikeId}/jobs`, "staff-t1", { serviceIds: [], date: "2026-12-10" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("rejects an inactive service when registering a job (AC8)", async () => {
    await db.doc(`tenants/${T1}/services/${serviceId}`).update({ active: false });

    const r = await call("POST", `/api/bikes/${bikeId}/jobs`, "staff-t1", { serviceIds: [serviceId], date: "2026-12-10" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("staff cannot read job costing (AC7)", async () => {
    const created = await call("POST", `/api/bikes/${bikeId}/jobs`, "staff-t1", { serviceIds: [serviceId], date: "2026-12-10" });
    const r = await call("GET", `/api/jobs/${created.body.id}/costing`, "staff-t1");
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
  });

  it("admin reads the job cost and profit recorded at registration (AC1, AC2)", async () => {
    const created = await call("POST", `/api/bikes/${bikeId}/jobs`, "staff-t1", { serviceIds: [serviceId], date: "2026-12-10" });
    const r = await call("GET", `/api/jobs/${created.body.id}/costing`, "admin-t1");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ totalCostCents: 4000, totalProfitCents: 1600 });
  });
});
