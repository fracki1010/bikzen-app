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
const T1 = "t-inventory-api";
const T2 = "t-inventory-api-other";

const USERS: Record<string, AuthUser> = {
  "admin-t1": { uid: "u-admin-1", tenantId: T1, role: "admin" },
  "staff-t1": { uid: "u-staff-1", tenantId: T1, role: "staff" },
  "admin-t2": { uid: "u-admin-2", tenantId: T2, role: "admin" },
};

let db: Firestore;
let server: Server;
let base: string;
let supplyId: string;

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
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-inventory-api" });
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
  supplyId = await createSupply(db, T1, { name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 10 });
});

describe("stock list and history (admin only)", () => {
  it("admin lists supplies with their current stock", async () => {
    const r = await call("GET", "/api/supplies", "admin-t1");
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      expect.objectContaining({ id: supplyId, name: "Pastilla", stockQuantity: 10, unitCostCents: 150 }),
    ]);
  });

  it("staff cannot list supplies with stock (AC: staff cannot buy or adjust)", async () => {
    const r = await call("GET", "/api/supplies", "staff-t1");
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
  });

  it("history lists the opening movement newest first", async () => {
    await call("POST", `/api/supplies/${supplyId}/adjustments`, "admin-t1", { quantity: -1, reason: "count" });
    const r = await call("GET", `/api/supplies/${supplyId}/movements`, "admin-t1");
    expect(r.status).toBe(200);
    expect(r.body.map((m: { type: string }) => m.type)).toEqual(["adjustment", "adjustment"]);
    expect(r.body[0]).toMatchObject({ quantity: -1, reason: "count" });
  });
});

describe("purchases", () => {
  it("admin records a purchase and stock and unit cost update (AC: purchase)", async () => {
    const r = await call("POST", `/api/supplies/${supplyId}/purchases`, "admin-t1", { quantity: 10, totalCostCents: 1800 });
    expect(r.status).toBe(201);

    const list = await call("GET", "/api/supplies", "admin-t1");
    expect(list.body[0]).toMatchObject({ stockQuantity: 20, unitCostCents: 180 });
  });

  it("staff cannot record a purchase (AC: staff cannot buy or adjust)", async () => {
    const r = await call("POST", `/api/supplies/${supplyId}/purchases`, "staff-t1", { quantity: 1, totalCostCents: 100 });
    expect(r.status).toBe(403);
  });

  it("rejects a purchase with zero quantity with VALIDATION", async () => {
    const r = await call("POST", `/api/supplies/${supplyId}/purchases`, "admin-t1", { quantity: 0, totalCostCents: 100 });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });
});

describe("fractional quantities", () => {
  it("rejects a purchase with more than three decimals with VALIDATION", async () => {
    const r = await call("POST", `/api/supplies/${supplyId}/purchases`, "admin-t1", { quantity: 0.0001, totalCostCents: 100 });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("a job that uses 0.05 of a unit leaves the stock as a decimal, with no float noise", async () => {
    const soapId = await createService(db, T1, {
      name: "Lavado",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [{ supplyId, quantity: 0.05 }],
    });
    await db.doc(`tenants/${T1}/customers/c1`).set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true, tenantId: T1 });
    await db.doc(`tenants/${T1}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: null, tenantId: T1 });

    for (let i = 0; i < 2; i++) {
      const r = await call("POST", "/api/bikes/b1/jobs", "staff-t1", { serviceIds: [soapId], date: "2026-12-10" });
      expect(r.status).toBe(201);
    }

    const list = await call("GET", "/api/supplies", "admin-t1");
    expect(list.body[0]).toMatchObject({ stockQuantity: 9.9 });
  });
});

describe("adjustments", () => {
  it("rejects an adjustment without a reason with VALIDATION (AC: reason required)", async () => {
    const r = await call("POST", `/api/supplies/${supplyId}/adjustments`, "admin-t1", { quantity: -1 });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("rejects an adjustment that would leave stock negative (AC: no negative stock)", async () => {
    const r = await call("POST", `/api/supplies/${supplyId}/adjustments`, "admin-t1", { quantity: -11, reason: "breakage" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "INSUFFICIENT_STOCK" });
  });

  it("staff cannot adjust stock (AC: staff cannot buy or adjust)", async () => {
    const r = await call("POST", `/api/supplies/${supplyId}/adjustments`, "staff-t1", { quantity: -1, reason: "count" });
    expect(r.status).toBe(403);
  });
});

describe("stock is only changed by movements", () => {
  it("PATCH with stockQuantity is rejected with VALIDATION", async () => {
    const r = await call("PATCH", `/api/supplies/${supplyId}`, "admin-t1", { stockQuantity: 999 });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("another tenant sees no supplies or movements (AC: tenant isolation)", async () => {
    const list = await call("GET", "/api/supplies", "admin-t2");
    expect(list.body).toEqual([]);
    const history = await call("GET", `/api/supplies/${supplyId}/movements`, "admin-t2");
    expect(history.body).toEqual([]);
  });
});

describe("job registration with stock", () => {
  it("a job that needs more stock than available returns INSUFFICIENT_STOCK with 409", async () => {
    const scarce = await createSupply(db, T1, { name: "Cable", unit: "cm", unitCostCents: 20, stockQuantity: 1 });
    const serviceId = await createService(db, T1, {
      name: "Cambio",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [{ supplyId: scarce, quantity: 5 }],
    });
    await db.doc(`tenants/${T1}/customers/c1`).set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true, tenantId: T1 });
    await db.doc(`tenants/${T1}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: null, tenantId: T1 });

    const r = await call("POST", "/api/bikes/b1/jobs", "staff-t1", { serviceIds: [serviceId], date: "2026-12-10" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "INSUFFICIENT_STOCK" });
  });
});
