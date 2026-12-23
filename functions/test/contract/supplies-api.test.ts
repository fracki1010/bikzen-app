import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createSupply } from "../../src/repositories/supplyRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

// Emulator project separate from the other suites.
const T1 = "t-supplies";

const USERS: Record<string, AuthUser> = {
  "admin-t1": { uid: "u-admin-1", tenantId: T1, role: "admin" },
  "staff-t1": { uid: "u-staff-1", tenantId: T1, role: "staff" },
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
    // Non-JSON responses (e.g. Express 404 HTML) keep body as null.
  }
  return { status: res.status, body: parsed as any };
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-supplies" });
  db = getFirestore();
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.recursiveDelete(db.collection("tenants").doc(T1));
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T1));
  supplyId = await createSupply(db, T1, { name: "Chain", unit: "unit", unitCostCents: 1500, stockQuantity: 10 });
});

describe("supply endpoints", () => {
  it("admin creates a supply in a unit or centimetre (AC9)", async () => {
    const r = await call("POST", "/api/supplies", "admin-t1", {
      name: "Cable",
      unit: "cm",
      unitCostCents: 20,
      stockQuantity: 500,
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: expect.any(String) });

    const stored = await db.doc(`tenants/${T1}/supplies/${r.body.id}`).get();
    expect(stored.data()).toMatchObject({ name: "Cable", unit: "cm", unitCostCents: 20, stockQuantity: 500 });
  });

  it("rejects an unknown unit and a negative cost with VALIDATION (AC9)", async () => {
    const badUnit = await call("POST", "/api/supplies", "admin-t1", {
      name: "Tape",
      unit: "gallon",
      unitCostCents: 100,
      stockQuantity: 1,
    });
    expect(badUnit.status).toBe(400);
    expect(badUnit.body).toMatchObject({ code: "VALIDATION" });

    const negativeCost = await call("POST", "/api/supplies", "admin-t1", {
      name: "Tape",
      unit: "unit",
      unitCostCents: -5,
      stockQuantity: 1,
    });
    expect(negativeCost.status).toBe(400);
    expect(negativeCost.body).toMatchObject({ code: "VALIDATION" });
  });

  it("forbids staff from creating supplies (AC9)", async () => {
    const r = await call("POST", "/api/supplies", "staff-t1", {
      name: "Chain",
      unit: "unit",
      unitCostCents: 1500,
      stockQuantity: 2,
    });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
  });

  it("admin edits the unit cost of an existing supply (AC3)", async () => {
    const r = await call("PATCH", `/api/supplies/${supplyId}`, "admin-t1", { unitCostCents: 1800 });
    expect(r.status).toBe(200);

    const stored = await db.doc(`tenants/${T1}/supplies/${supplyId}`).get();
    expect(stored.data()).toMatchObject({ unitCostCents: 1800 });
  });

  it("rejects a non-integer edit with VALIDATION (AC9)", async () => {
    const r = await call("PATCH", `/api/supplies/${supplyId}`, "admin-t1", { unitCostCents: 15.5 });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("stores, edits and clears the minimum stock and the bikes per unit", async () => {
    const created = await call("POST", "/api/supplies", "admin-t1", {
      name: "Grease",
      unit: "unit",
      unitCostCents: 100,
      stockQuantity: 0,
      minStockQuantity: 1.5,
      bikesPerUnit: 40,
    });
    expect(created.status).toBe(201);
    const path = `/api/supplies/${created.body.id}`;
    expect((await call("GET", path, "admin-t1")).body).toMatchObject({ stockQuantity: 0, minStockQuantity: 1.5, bikesPerUnit: 40 });

    expect((await call("PATCH", path, "admin-t1", { minStockQuantity: null, bikesPerUnit: 20 })).status).toBe(200);
    const list = await call("GET", "/api/supplies", "admin-t1");
    expect(list.body.find((s: { id: string }) => s.id === created.body.id)).toMatchObject({ minStockQuantity: null, bikesPerUnit: 20 });
    // Supplies saved without these fields answer null.
    expect(list.body.find((s: { id: string }) => s.id === supplyId)).toMatchObject({ minStockQuantity: null, bikesPerUnit: null });

    for (const bad of [{ minStockQuantity: -1 }, { minStockQuantity: "2" }, { bikesPerUnit: 0 }, { bikesPerUnit: 2.5 }, { bikesPerUnit: 1001 }]) {
      expect((await call("PATCH", path, "admin-t1", bad)).body, JSON.stringify(bad)).toMatchObject({ code: "VALIDATION" });
    }
  });

  it("refuses a repeated name, whatever its capitals, accents or spaces", async () => {
    const supply = (name: string) => ({ name, unit: "unit", unitCostCents: 1, stockQuantity: 0 });
    expect((await call("POST", "/api/supplies", "admin-t1", supply("Cámara  29"))).status).toBe(201);
    const repeated = await call("POST", "/api/supplies", "admin-t1", supply(" CAMARA 29 "));
    expect(repeated.status).toBe(409);
    expect(repeated.body).toMatchObject({ code: "DUPLICATE" });
    expect((await call("PATCH", `/api/supplies/${supplyId}`, "admin-t1", { name: "camara 29" })).status).toBe(409);
    // Its own name written differently is not a repeat.
    expect((await call("PATCH", `/api/supplies/${supplyId}`, "admin-t1", { name: "CHAIN" })).status).toBe(200);
    expect((await call("GET", "/api/supplies", "admin-t1")).body).toHaveLength(2);
  });

  it("stores a name once when two requests arrive together", async () => {
    const body = { name: "Pedal", unit: "unit", unitCostCents: 1, stockQuantity: 0 };
    const results = await Promise.all([1, 2, 3].map(() => call("POST", "/api/supplies", "admin-t1", body)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it("keeps supplies that already had a repeated name editable", async () => {
    const twin = db.collection(`tenants/${T1}/supplies`).doc();
    await twin.set({ name: "Chain", unit: "unit", unitCostCents: 1, stockQuantity: 0, tenantId: T1 });
    expect((await call("PATCH", `/api/supplies/${twin.id}`, "admin-t1", { name: "Chain", minStockQuantity: 2 })).status).toBe(200);
  });

  it("forbids staff from editing supplies (AC9)", async () => {
    const r = await call("PATCH", `/api/supplies/${supplyId}`, "staff-t1", { unitCostCents: 1 });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
  });
});
