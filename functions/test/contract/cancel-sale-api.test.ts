import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-cancel-sale";
const OTHER = "t-cancel-other";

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

const cancel = (id: string, body: unknown = { reason: "Error de carga" }, token?: string) =>
  call("POST", `/api/sales/${id}/cancel`, body, token);
const stock = async () => (await db.doc(`tenants/${T}/supplies/s1`).get()).get("stockQuantity");
const expectedCents = async () => (await call("GET", "/api/cash/current")).body.expectedCents;
const balance = async () => (await call("GET", "/api/customers/c1/balance")).body.balanceCents;

async function openDetail() {
  const current = await call("GET", "/api/cash/current");
  const { body } = await call("GET", `/api/cash/sessions/${current.body.session.id}`);
  // The rows must always explain the drawer, cancelled sales included.
  expect(1000 + (body.totalsByMethod.cash ?? 0)).toBe(current.body.expectedCents);
  return body;
}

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
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T));
  await db.doc(`tenants/${T}/customers/c1`).set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true, tenantId: T });
  await db.doc(`tenants/${T}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", tenantId: T });
  await db.doc(`tenants/${T}/supplies/s1`).set({ name: "Cámara", salePriceCents: 4000, stockQuantity: 10, tenantId: T });
  await call("POST", "/api/cash/sessions", { openingCents: 1000 });
});

describe("cancelling a sale", () => {
  it("cash: takes the money out once, gives the stock back and keeps the reason and the user", async () => {
    const id = await sell({ paymentMethod: "cash" });
    expect(await expectedCents()).toBe(9000);
    expect(await stock()).toBe(8);

    expect((await cancel(id)).status).toBe(200);
    expect(await expectedCents()).toBe(1000);
    expect(await stock()).toBe(10);

    const back = await db.collection(`tenants/${T}/supplyMovements`).where("cancelledSaleId", "==", id).get();
    expect(back.docs.map((doc) => doc.data())).toMatchObject([{ supplyId: "s1", type: "sale_cancelled", quantity: 2 }]);

    const detail = await openDetail();
    expect(detail.sales[0].status).toBe("cancelled");
    expect(detail.salesByMethod).toEqual({});
    expect(detail.timeline.map((r: any) => [r.kind, r.amountCents])).toEqual([["sale", 8000], ["cancellation", -8000]]);
    expect(detail.timeline[1]).toMatchObject({ description: "Error de carga", user: "Franco", source: { type: "sale", id } });
  });

  it("restores the quantity the sale took, even if the stock and the price changed later", async () => {
    const id = await sell({ paymentMethod: "cash" });
    await db.doc(`tenants/${T}/supplies/s1`).update({ stockQuantity: 3, salePriceCents: 9999 });
    await cancel(id);
    expect(await stock()).toBe(5);
    expect(await expectedCents()).toBe(1000);
  });

  it("other methods: the drawer does not move and the totals by method go back to zero", async () => {
    const id = await sell({ paymentMethod: "transfer" });
    await cancel(id);
    expect(await expectedCents()).toBe(1000);
    const detail = await openDetail();
    expect(detail.totalsByMethod).toEqual({ transfer: 0 });
    expect(detail.timeline[1]).toMatchObject({ kind: "cancellation", description: "Error de carga", user: "Franco", amountCents: -8000 });
    expect(detail.adjustments).toEqual([]);
  });

  it("split sale: only the cash part leaves the drawer and the debt disappears", async () => {
    const id = await sell({ customerId: "c1", payments: [{ method: "cash", amountCents: 3000 }, { method: "account", amountCents: 5000 }] });
    expect(await balance()).toBe(5000);
    await cancel(id);
    expect(await expectedCents()).toBe(1000);
    expect(await balance()).toBe(0);
    expect((await call("GET", "/api/customers/c1/debts")).body).toEqual([]);
    expect((await call("GET", "/api/customers/c1/balance")).body.recentSales).toEqual([]);
    expect((await openDetail()).totalsByMethod).toEqual({ cash: 0, account: 0 });
  });

  it("keeps a debt payment charged together with the sale: only the sale is undone", async () => {
    await sell({ customerId: "c1", paymentMethod: "account" });
    const id = await sell({ customerId: "c1", paymentMethod: "cash", debtPaymentCents: 3000 });
    await cancel(id);
    expect(await expectedCents()).toBe(4000);
    expect(await balance()).toBe(5000);
    await openDetail();
  });

  it("cancels a sale stored before status, payments and users existed", async () => {
    const { body } = await call("GET", "/api/cash/current");
    await db.doc(`tenants/${T}/sales/old`).set({ paymentMethod: "cash", totalCents: 4000, lines: [], cashSessionId: body.session.id, createdAt: new Date().toISOString(), tenantId: T });
    expect((await cancel("old")).status).toBe(200);
    expect(await expectedCents()).toBe(1000);
  });

  it("still cancels when the supply no longer exists", async () => {
    const id = await sell({ paymentMethod: "cash" });
    await db.doc(`tenants/${T}/supplies/s1`).delete();
    expect((await cancel(id)).status).toBe(200);
    expect(await expectedCents()).toBe(1000);
  });

  it("a cancelled debt cannot be charged", async () => {
    const id = await sell({ customerId: "c1", paymentMethod: "account" });
    await cancel(id);
    const res = await call("POST", "/api/sales", { lines: [{ supplyId: "s1", quantity: 1 }], customerId: "c1", paymentMethod: "cash", debtPaymentCents: 1000 });
    expect(res.status).toBe(400);
  });

  it("refuses an account sale the customer already paid in part, and changes nothing", async () => {
    const id = await sell({ customerId: "c1", paymentMethod: "account" });
    await call("POST", "/api/customers/c1/payments", { amountCents: 1000, method: "cash" });
    const res = await cancel(id);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("DEBT_ALREADY_PAID");
    expect(await stock()).toBe(8);
    expect(await balance()).toBe(7000);
  });

  it("job charge: the job can be charged again and its stock is not touched", async () => {
    await db.doc(`tenants/${T}/jobs/j1`).set({ bikeId: "b1", totalSaleCents: 2500, lines: [], tenantId: T });
    const charge = await call("POST", "/api/jobs/j1/charge", { paymentMethod: "cash" });
    expect((await cancel(charge.body.id)).status).toBe(200);
    expect(await expectedCents()).toBe(1000);
    expect(await stock()).toBe(10);
    expect((await openDetail()).timeline.at(-1).source).toEqual({ type: "job", id: "j1" });
    expect((await call("POST", "/api/jobs/j1/charge", { paymentMethod: "cash" })).status).toBe(201);
    expect(await expectedCents()).toBe(3500);
  });

  it("takes a cancelled quick service out of the bike history", async () => {
    const lines = [{ kind: "service", description: "Centrado", unitPriceCents: 2000, bikeId: "b1" }];
    const id = await sell({ lines, customerId: "c1", paymentMethod: "cash" });
    expect((await call("GET", "/api/bikes/b1/services")).body).toHaveLength(1);
    await cancel(id);
    expect((await call("GET", "/api/bikes/b1/services")).body).toEqual([]);
  });

  it("needs a reason of up to 120 characters", async () => {
    const id = await sell({ paymentMethod: "cash" });
    for (const body of [{}, { reason: "   " }, { reason: "x".repeat(121) }, { reason: 5 }]) {
      expect((await cancel(id, body)).status).toBe(400);
    }
    expect(await expectedCents()).toBe(9000);
    expect((await cancel(id, { reason: "x".repeat(120) })).status).toBe(200);
  });

  it("happens once, even with several requests at the same time", async () => {
    const id = await sell({ paymentMethod: "cash" });
    const results = await Promise.all([cancel(id), cancel(id), cancel(id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await expectedCents()).toBe(1000);
    expect(await stock()).toBe(10);
  }, 30_000);

  it("refuses sales of a closed session, also when a new one is open", async () => {
    const id = await sell({ paymentMethod: "cash" });
    await call("POST", "/api/cash/close", { countedCents: 9000 });
    expect((await cancel(id)).status).toBe(409);
    await call("POST", "/api/cash/sessions", { openingCents: 1000 });
    const res = await cancel(id);
    expect(res.body.code).toBe("CASH_CLOSED");
    expect(await stock()).toBe(8);
  });

  it("is admin only, and never reaches another company", async () => {
    const id = await sell({ paymentMethod: "cash" });
    expect((await cancel(id, undefined, "staff-t")).status).toBe(403);
    expect((await cancel(id, undefined, "admin-other")).status).toBe(404);
    expect((await cancel("nope")).status).toBe(404);
    expect(await stock()).toBe(8);
  });
});
