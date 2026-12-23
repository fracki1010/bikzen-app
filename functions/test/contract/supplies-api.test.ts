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

  it("forbids staff from editing supplies (AC9)", async () => {
    const r = await call("PATCH", `/api/supplies/${supplyId}`, "staff-t1", { unitCostCents: 1 });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
  });
});
