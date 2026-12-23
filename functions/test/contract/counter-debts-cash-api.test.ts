import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-counter";
const OTHER = "t-counter-other";

const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", name: "Franco", tenantId: T, role: "admin" },
  "staff-t": { uid: "u-staff", tenantId: T, role: "staff" },
  "admin-other": { uid: "u-other", tenantId: OTHER, role: "admin" },
};

let db: Firestore;
let server: Server;
let base: string;

async function call(method: string, path: string, body?: unknown, token = "admin-t") {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as any };
}

async function sell(body: Record<string, unknown>): Promise<string> {
  const res = await call("POST", "/api/sales", { lines: [{ supplyId: "s1", quantity: 2 }], ...body });
  expect(res.status).toBe(201);
  return res.body.id;
}

const stock = async () => (await db.doc(`tenants/${T}/supplies/s1`).get()).get("stockQuantity");
const debts = async () => (await call("GET", "/api/customers/c1/debts")).body;
const owe = () => sell({ paymentMethod: "account", customerId: "c1" }); // 8000 on account, 2 units
const service = { kind: "service", description: "Ajuste de frenos", unitPriceCents: 1500, bikeId: "b1" };

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-cancel-sale" });
  db = getFirestore();
  const verifyToken = async (token: string) => USERS[token] ?? null;
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.recursiveDelete(db.collection("tenants").doc(T));
  await db.recursiveDelete(db.collection("tenants").doc(OTHER));
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T));
  await db.recursiveDelete(db.collection("tenants").doc(OTHER));
  await db.doc(`tenants/${T}/customers/c1`).set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true, tenantId: T });
  await db.doc(`tenants/${T}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", tenantId: T });
  await db.doc(`tenants/${T}/supplies/s1`).set({ name: "Cámara", salePriceCents: 4000, stockQuantity: 10, tenantId: T });
  await call("POST", "/api/cash/sessions", { openingCents: 1000 });
});

describe("counter, debts and cash together", () => {
  it("sells a service with supplies: only the supply moves stock, and the drawer row names both", async () => {
    await sell({ paymentMethod: "transfer", customerId: "c1", lines: [service, { supplyId: "s1", quantity: 0.5 }] });
    expect(await stock()).toBe(9.5);
    const { body } = await call("GET", `/api/cash/sessions/${(await call("GET", "/api/cash/current")).body.session.id}`);
    expect(body.timeline).toHaveLength(1);
    expect(body.timeline[0]).toMatchObject({ kind: "sale", method: "transfer", amountCents: 3500, user: "Franco" });
    expect(body.timeline[0].description).toContain("Ajuste de frenos");
    expect(body.timeline[0].description).toContain("Cámara");
  });

  it("a debt payment lowers the open debt, a full one clears the list, and neither touches the stock", async () => {
    await owe();
    expect(await stock()).toBe(8);
    expect((await call("POST", "/api/customers/c1/payments", { amountCents: 3000, method: "transfer" })).status).toBe(201);
    expect(await debts()).toMatchObject([{ amountCents: 8000, pendingCents: 5000, description: "Cámara" }]);

    await sell({ paymentMethod: "cash", customerId: "c1", lines: [service], debtPaymentCents: 5000 });
    expect(await debts()).toEqual([]);
    expect(await stock()).toBe(8);

    const { body } = await call("GET", `/api/cash/sessions/${(await call("GET", "/api/cash/current")).body.session.id}`);
    const paid = body.timeline.filter((r: any) => r.kind === "debt_payment");
    expect(paid.map((r: any) => [r.method, r.amountCents, r.description]).sort()).toEqual([["cash", 5000, "Ana"], ["transfer", 3000, "Ana"]]);
    const totals: Record<string, number> = {};
    for (const row of body.timeline) totals[row.method] = (totals[row.method] ?? 0) + row.amountCents;
    expect(body.totalsByMethod).toEqual(totals);
  });

  it("describes the debt of a workshop job with its services and its bike", async () => {
    await db.doc(`tenants/${T}/jobs/j1`).set({ bikeId: "b1", totalSaleCents: 2500, lines: [{ name: "Centrado", salePriceCents: 2500 }], tenantId: T });
    expect((await call("POST", "/api/jobs/j1/charge", { paymentMethod: "account" })).status).toBe(201);
    expect(await debts()).toMatchObject([{ pendingCents: 2500, description: "Centrado", bike: "Oxford Rutero" }]);
  });

  it("keeps what was counted, expected and missing when the drawer is closed", async () => {
    const id = (await call("GET", "/api/cash/current")).body.session.id;
    expect((await call("POST", "/api/cash/close", { countedCents: 700 })).status).toBe(200);
    expect((await call("GET", `/api/cash/sessions/${id}`)).body.session).toMatchObject({
      status: "closed",
      countedCents: 700,
      expectedCents: 1000,
      differenceCents: -300,
    });
  });
});

describe("another company", () => {
  it("cannot read the debts, the bike services or the cash session", async () => {
    await owe();
    await sell({ paymentMethod: "cash", customerId: "c1", lines: [service] });
    const id = (await call("GET", "/api/cash/current")).body.session.id;
    // The same requests do return data to the owner.
    expect(await debts()).toHaveLength(1);
    expect((await call("GET", "/api/bikes/b1/services")).body).toHaveLength(1);

    for (const path of ["/api/customers/c1/debts", "/api/bikes/b1/services"]) {
      const res = await call("GET", path, undefined, "admin-other");
      expect(res.status === 404 || (Array.isArray(res.body) && res.body.length === 0), path).toBe(true);
    }
    expect((await call("GET", `/api/cash/sessions/${id}`, undefined, "admin-other")).status).toBe(404);
  });

  it("cannot sell this company's products, use its bikes or collect its debts", async () => {
    await owe();
    expect((await call("POST", "/api/cash/sessions", { openingCents: 0 }, "admin-other")).status).toBe(201);
    const attempts: [string, Record<string, unknown>][] = [
      ["/api/sales", { paymentMethod: "cash", lines: [{ supplyId: "s1", quantity: 1 }] }],
      ["/api/sales", { paymentMethod: "cash", customerId: "c1", lines: [service] }],
      ["/api/sales", { paymentMethod: "cash", customerId: "c1", lines: [{ ...service, bikeId: undefined }], debtPaymentCents: 1000 }],
      ["/api/customers/c1/payments", { amountCents: 1000, method: "cash" }],
    ];
    for (const [path, body] of attempts) {
      const { status } = await call("POST", path, body, "admin-other");
      expect([400, 404], JSON.stringify(body)).toContain(status);
    }
    expect(await stock()).toBe(8);
    expect(await debts()).toMatchObject([{ pendingCents: 8000 }]);
    expect((await db.collection(`tenants/${OTHER}/sales`).get()).empty).toBe(true);
  });
});

it("refuses the debts of a customer to staff", async () => {
  expect((await call("GET", "/api/customers/c1/debts", undefined, "staff-t")).status).toBe(403);
});
