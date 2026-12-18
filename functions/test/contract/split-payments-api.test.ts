import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-split-payments";

const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", tenantId: T, role: "admin" },
  "staff-t": { uid: "u-staff", tenantId: T, role: "staff" },
};

let db: Firestore;
let server: Server;
let base: string;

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
  return { status: res.status, body: (text ? JSON.parse(text) : null) as any };
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-split-payments" });
  db = getFirestore();
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.recursiveDelete(db.collection("tenants").doc(T));
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T));
  await db.doc(`tenants/${T}/customers/c1`).set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true, tenantId: T });
  await db.doc(`tenants/${T}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: null, tenantId: T });
  await db.doc(`tenants/${T}/supplies/s1`).set({
    name: "Cámara",
    salePriceCents: 4000,
    stockQuantity: 10,
    tenantId: T,
  });
});

async function newJob(salePriceCents: number) {
  const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", {
    serviceIds: [],
    date: "2026-12-14",
    customLines: [{ name: "Cambio de cámara", salePriceCents, costCents: 0 }],
  });
  return res.body.id as string;
}

describe("split payments on a counter sale", () => {
  it("cash plus account: the drawer gets only the cash part and the balance gets only the account part", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 2 }],
      payments: [
        { method: "cash", amountCents: 3000 },
        { method: "account", amountCents: 5000 },
      ],
      customerId: "c1",
    });
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(8000);

    const sale = (await db.doc(`tenants/${T}/sales/${res.body.id}`).get()).data()!;
    expect(sale).toMatchObject({ paymentMethod: "mixed", cashCents: 3000, accountCents: 5000, customerId: "c1" });

    const balance = await call("GET", "/api/customers/c1/balance", "admin-t");
    expect(balance.body.balanceCents).toBe(5000);

    const current = await call("GET", "/api/cash/current", "admin-t");
    expect(current.body.expectedCents).toBe(3000);
    expect(current.body.cashSalesCents).toBe(3000);
  });

  it("transfer plus cash: nothing from the transfer enters the drawer", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 1 }],
      payments: [
        { method: "transfer", amountCents: 1000 },
        { method: "cash", amountCents: 3000 },
      ],
    });
    expect(res.status).toBe(201);
    const current = await call("GET", "/api/cash/current", "admin-t");
    expect(current.body.cashSalesCents).toBe(3000);
    const sessionId = (await db.doc(`tenants/${T}/sales/${res.body.id}`).get()).data()!.cashSessionId;
    const detail = await call("GET", `/api/cash/sessions/${sessionId}`, "admin-t");
    expect(detail.body.salesByMethod).toEqual({ transfer: 1000, cash: 3000 });
  });

  it("refuses parts that do not add up to the total, repeat a method, or use a non-positive amount", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const base = { lines: [{ supplyId: "s1", quantity: 1 }] };
    const short = await call("POST", "/api/sales", "admin-t", {
      ...base,
      payments: [{ method: "cash", amountCents: 3000 }],
    });
    expect(short.status).toBe(400);
    const repeated = await call("POST", "/api/sales", "admin-t", {
      ...base,
      payments: [
        { method: "cash", amountCents: 2000 },
        { method: "cash", amountCents: 2000 },
      ],
    });
    expect(repeated.status).toBe(400);
    const zero = await call("POST", "/api/sales", "admin-t", {
      ...base,
      payments: [
        { method: "cash", amountCents: 0 },
        { method: "transfer", amountCents: 4000 },
      ],
    });
    expect(zero.status).toBe(400);
  });

  it("an account part without a customer is refused and nothing is recorded or taken from stock", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 1 }],
      payments: [
        { method: "cash", amountCents: 1000 },
        { method: "account", amountCents: 3000 },
      ],
    });
    expect(res.status).toBe(400);
    expect((await db.doc(`tenants/${T}/supplies/s1`).get()).data()!.stockQuantity).toBe(10);
  });
});

describe("split payments on a job charge", () => {
  it("cash plus account: the job is marked charged and the account part adds to the owner's balance", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const jobId = await newJob(4500);
    const res = await call("POST", `/api/jobs/${jobId}/charge`, "admin-t", {
      payments: [
        { method: "cash", amountCents: 1500 },
        { method: "account", amountCents: 3000 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(4500);
    const sale = (await db.doc(`tenants/${T}/sales/${res.body.id}`).get()).data()!;
    expect(sale).toMatchObject({ paymentMethod: "mixed", cashCents: 1500, accountCents: 3000, customerId: "c1" });
    expect((await call("GET", "/api/customers/c1/balance", "admin-t")).body.balanceCents).toBe(3000);
  });

  it("parts that do not add up to the job total are refused and the job stays unpaid", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const jobId = await newJob(4500);
    const res = await call("POST", `/api/jobs/${jobId}/charge`, "admin-t", {
      payments: [{ method: "cash", amountCents: 4000 }],
    });
    expect(res.status).toBe(400);
    expect((await db.doc(`tenants/${T}/jobs/${jobId}`).get()).data()!.chargedSaleId).toBeUndefined();
  });
});
