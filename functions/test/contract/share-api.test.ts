import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createService } from "../../src/repositories/serviceRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T1 = "t-share";
const T2 = "t-share-other";

const USERS: Record<string, AuthUser> = {
  "admin-t1": { uid: "u-admin-1", tenantId: T1, role: "admin" },
  "staff-t1": { uid: "u-staff-1", tenantId: T1, role: "staff" },
  "admin-t2": { uid: "u-admin-2", tenantId: T2, role: "admin" },
};

let db: Firestore;
let server: Server;
let base: string;
let serviceId: string;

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
  return { status: res.status, body: parsed as any, text };
}

async function resetTenants() {
  await db.recursiveDelete(db.collection("tenants").doc(T1));
  await db.recursiveDelete(db.collection("tenants").doc(T2));
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-share" });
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
  await db.doc(`tenants/${T1}/customers/c1`).set({ name: "Ana Pérez", nameLower: "ana pérez", phone: "3511234567", active: true, tenantId: T1 });
  await db.doc(`tenants/${T1}/customers/c2`).set({ name: "Bruno Díaz", nameLower: "bruno díaz", phone: "3510000001", active: true, tenantId: T1 });
  await db.doc(`tenants/${T1}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: "OX-1", tenantId: T1 });
  await db.doc(`tenants/${T1}/bikes/b2`).set({ customerId: "c2", brand: "Canyon", model: "Grail", identifier: null, tenantId: T1 });
  serviceId = await createService(db, T1, {
    name: "Service completo",
    laborCents: 2500,
    marginPercent: 10,
    priceOverrideCents: null,
    recipe: [],
  });
  const job = await call("POST", "/api/bikes/b1/jobs", "staff-t1", {
    serviceIds: [serviceId],
    date: "2026-12-10",
    notes: "dato interno del taller",
  });
  expect(job.status).toBe(201);
});

describe("bicicletas list", () => {
  it("staff lists every bike with its owner, sorted by brand and model", async () => {
    const r = await call("GET", "/api/bikes", "staff-t1");
    expect(r.status).toBe(200);
    expect(r.body.map((b: { id: string }) => b.id)).toEqual(["b2", "b1"]);
    expect(r.body[0]).toMatchObject({ brand: "Canyon", customerName: "Bruno Díaz" });
  });

  it("another tenant sees no bikes", async () => {
    const r = await call("GET", "/api/bikes", "admin-t2");
    expect(r.body).toEqual([]);
  });
});

describe("bike detail total", () => {
  it("shows the total spent on the bike as the sum of its job prices", async () => {
    const r = await call("GET", "/api/bikes/b1", "staff-t1");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ brand: "Oxford", customerName: "Ana Pérez", totalSpentCents: 2750 });
  });
});

describe("owner share link", () => {
  it("a bike starts without a link", async () => {
    const r = await call("GET", "/api/bikes/b1/share", "staff-t1");
    expect(r.body).toEqual({ enabled: false, token: null });
  });

  it("regenerating creates an enabled link that the public endpoint serves", async () => {
    const created = await call("POST", "/api/bikes/b1/share/regenerate", "staff-t1");
    expect(created.status).toBe(200);
    expect(created.body.token).toMatch(/^[A-Za-z0-9_-]{32}$/);

    const pub = await call("GET", `/api/public/share/${created.body.token}`);
    expect(pub.status).toBe(200);
    expect(pub.body).toEqual({
      brand: "Oxford",
      model: "Rutero",
      identifier: "OX-1",
      jobs: [{ date: "2026-12-10", detail: null, services: ["Service completo"], amountCents: 2750 }],
      totalSpentCents: 2750,
    });
  });

  it("the public view never shows notes, costs, the owner or other bikes", async () => {
    const created = await call("POST", "/api/bikes/b1/share/regenerate", "staff-t1");
    const pub = await call("GET", `/api/public/share/${created.body.token}`);
    expect(pub.text).not.toContain("dato interno");
    expect(pub.text).not.toContain("Ana Pérez");
    expect(pub.text).not.toContain("Canyon");
    expect(pub.text).not.toMatch(/cost|profit|customerId|notes/i);
  });

  it("regenerating invalidates the previous link", async () => {
    const first = await call("POST", "/api/bikes/b1/share/regenerate", "staff-t1");
    const second = await call("POST", "/api/bikes/b1/share/regenerate", "staff-t1");
    expect(second.body.token).not.toBe(first.body.token);

    expect((await call("GET", `/api/public/share/${first.body.token}`)).status).toBe(404);
    expect((await call("GET", `/api/public/share/${second.body.token}`)).status).toBe(200);
  });

  it("disabling hides the link and enabling brings the same one back", async () => {
    const created = await call("POST", "/api/bikes/b1/share/regenerate", "staff-t1");
    await call("PATCH", "/api/bikes/b1/share", "staff-t1", { enabled: false });
    expect((await call("GET", `/api/public/share/${created.body.token}`)).status).toBe(404);

    await call("PATCH", "/api/bikes/b1/share", "staff-t1", { enabled: true });
    expect((await call("GET", `/api/public/share/${created.body.token}`)).status).toBe(200);
  });

  it("an unknown token returns NOT_FOUND without saying why", async () => {
    const r = await call("GET", "/api/public/share/not-a-real-token-0000000000000000");
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects a non-boolean enabled value with VALIDATION", async () => {
    const r = await call("PATCH", "/api/bikes/b1/share", "staff-t1", { enabled: "yes" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("another tenant cannot read or regenerate this bike's link", async () => {
    const r = await call("POST", "/api/bikes/b1/share/regenerate", "admin-t2");
    expect(r.status).toBe(404);
    expect((await call("GET", "/api/bikes/b1/share", "admin-t2")).status).toBe(404);
  });

  it("the protected API still rejects requests without a token", async () => {
    expect((await call("GET", "/api/bikes")).status).toBe(401);
  });
});
