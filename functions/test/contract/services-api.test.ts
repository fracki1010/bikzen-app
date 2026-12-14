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

// Emulator project separate from the rules and integration tests.
const T1 = "t-contract";
const T2 = "t-other";

const USERS: Record<string, AuthUser> = {
  "admin-t1": { uid: "u-admin-1", tenantId: T1, role: "admin" },
  "staff-t1": { uid: "u-staff-1", tenantId: T1, role: "staff" },
  "admin-t2": { uid: "u-admin-2", tenantId: T2, role: "admin" },
};

let db: Firestore;
let server: Server;
let base: string;
let supplyId: string;
let activeId: string;
let inactiveId: string;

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
    // Non-JSON responses (e.g. Express 404 HTML) keep body as null.
  }
  return { status: res.status, body: parsed as any };
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-contract" });
  db = getFirestore();
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.recursiveDelete(db.collection("tenants").doc(T1));
  await db.recursiveDelete(db.collection("tenants").doc(T2));
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T1));
  await db.recursiveDelete(db.collection("tenants").doc(T2));

  supplyId = await createSupply(db, T1, { name: "Chain", unit: "unit", unitCostCents: 1500, stockQuantity: 10 });
  activeId = await createService(db, T1, {
    name: "Tune-up",
    laborCents: 2500,
    marginPercent: 40,
    priceOverrideCents: null,
    recipe: [{ supplyId, quantity: 1 }],
  });
  inactiveId = await createService(db, T1, {
    name: "Old job",
    laborCents: 1000,
    marginPercent: 10,
    priceOverrideCents: null,
    recipe: [],
  });
  await db.doc(`tenants/${T1}/services/${inactiveId}`).update({ active: false });
});

describe("service endpoints", () => {
  it("rejects a recipe quantity of zero with VALIDATION (AC5)", async () => {
    const r = await call("POST", "/api/services", "admin-t1", {
      name: "Bad",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [{ supplyId, quantity: 0 }],
    });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("forbids staff from creating services (AC7)", async () => {
    const r = await call("POST", "/api/services", "staff-t1", {
      name: "Staff job",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [],
    });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
  });

  it("staff list returns only id, name, description, active and price, and hides inactive services (AC7, AC8)", async () => {
    const r = await call("GET", "/api/services", "staff-t1");
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      { id: activeId, name: "Tune-up", description: null, active: true, salePriceCents: 5600 },
    ]);
  });

  it("staff cannot read service costing (AC7)", async () => {
    const r = await call("GET", `/api/services/${activeId}/costing`, "staff-t1");
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
  });

  it("admin reads service costing with cost and profit (AC1, AC2)", async () => {
    const r = await call("GET", `/api/services/${activeId}/costing`, "admin-t1");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ costCents: 4000, profitCents: 1600 });
  });

  it("another tenant sees no services (AC6)", async () => {
    const r = await call("GET", "/api/services", "admin-t2");
    expect(r.status).toBe(200);
    expect(r.body).toEqual([]);
  });

  it("rejects requests without a valid token (AC6)", async () => {
    const r = await call("GET", "/api/services");
    expect(r.status).toBe(401);
  });
});
