import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-debt-charge";

const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", tenantId: T, role: "admin" },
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
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-debt-charge" });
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
  await db.doc(`tenants/${T}/supplies/s1`).set({ name: "Cámara", salePriceCents: 4000, stockQuantity: 10, tenantId: T });
  await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
  // Ana owes 4000: a sale on account.
  const owed = await call("POST", "/api/sales", "admin-t", {
    lines: [{ supplyId: "s1", quantity: 1 }],
    paymentMethod: "account",
    customerId: "c1",
  });
  expect(owed.status).toBe(201);
});

describe("charging a customer's debt with a sale", () => {
  it("records the sale and one customer payment for the debt, and lowers the balance by the debt paid", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 1 }],
      paymentMethod: "cash",
      customerId: "c1",
      debtPaymentCents: 1000,
    });
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(4000);

    const payments = await db.collection(`tenants/${T}/customerPayments`).where("customerId", "==", "c1").get();
    const amounts = payments.docs.map((doc) => doc.data().amountCents).sort();
    expect(amounts).toEqual([1000]);
    expect(payments.docs[0]!.data().method).toBe("cash");

    // Owed 4000 on account, paid 1000 of it: 3000 left.
    const balance = await call("GET", "/api/customers/c1/balance", "admin-t");
    expect(balance.body.balanceCents).toBe(3000);
  });

  it("splits the debt across the payment parts first and leaves the rest to the sale", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 1 }],
      payments: [
        { method: "cash", amountCents: 2000 },
        { method: "transfer", amountCents: 3000 },
      ],
      customerId: "c1",
      debtPaymentCents: 1000,
    });
    expect(res.status).toBe(201);

    const sale = await db.doc(`tenants/${T}/sales/${res.body.id}`).get();
    expect(sale.data()!.payments).toEqual([
      { method: "cash", amountCents: 1000 },
      { method: "transfer", amountCents: 3000 },
    ]);
    const payments = await db.collection(`tenants/${T}/customerPayments`).where("customerId", "==", "c1").get();
    expect(payments.docs.map((doc) => doc.data().amountCents)).toEqual([1000]);
  });

  it("lists the open debt with its pending amount", async () => {
    const res = await call("GET", "/api/customers/c1/debts", "admin-t");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].pendingCents).toBe(4000);
  });

  it("refuses a debt payment without a customer", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 1 }],
      paymentMethod: "cash",
      debtPaymentCents: 1000,
    });
    expect(res.status).toBe(400);
  });

  it("refuses a debt payment above what the customer owes, and leaves no sale behind", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 1 }],
      paymentMethod: "cash",
      customerId: "c1",
      debtPaymentCents: 4001,
    });
    expect(res.status).toBe(400);
    const sales = await db.collection(`tenants/${T}/sales`).where("customerId", "==", "c1").get();
    expect(sales.size).toBe(1);
  });

  it("refuses a debt payment mixed with an account part", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 1 }],
      payments: [
        { method: "cash", amountCents: 1000 },
        { method: "account", amountCents: 4000 },
      ],
      customerId: "c1",
      debtPaymentCents: 1000,
    });
    expect(res.status).toBe(400);
  });
});

describe("quick service lines with a bike", () => {
  beforeEach(async () => {
    await db.doc(`tenants/${T}/customers/c2`).set({ name: "Bruno", nameLower: "bruno", phone: "3517654321", active: true, tenantId: T });
    await db.doc(`tenants/${T}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: null, tenantId: T });
    await db.doc(`tenants/${T}/bikes/b2`).set({ customerId: "c2", brand: "Venzo", model: "Ruta", identifier: null, tenantId: T });
  });

  it("refuses a service on a bike that belongs to another customer", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ kind: "service", description: "Ajuste", unitPriceCents: 1500, bikeId: "b2" }],
      paymentMethod: "cash",
      customerId: "c1",
    });
    expect(res.status).toBe(400);
  });

  it("records a service on the customer's own bike and lists it in that bike's history", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ kind: "service", description: "Ajuste de frenos", unitPriceCents: 1500, bikeId: "b1" }],
      paymentMethod: "cash",
      customerId: "c1",
    });
    expect(res.status).toBe(201);

    const history = await call("GET", "/api/bikes/b1/services", "admin-t");
    expect(history.status).toBe(200);
    expect(history.body).toHaveLength(1);
    expect(history.body[0]).toMatchObject({ description: "Ajuste de frenos", priceCents: 1500 });
  });

  it("records a service with no bike and no stock movement", async () => {
    const before = await db.collection(`tenants/${T}/supplyMovements`).get();
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ kind: "service", description: "Cambio de cubierta", unitPriceCents: 1500 }],
      paymentMethod: "cash",
    });
    expect(res.status).toBe(201);
    const after = await db.collection(`tenants/${T}/supplyMovements`).get();
    expect(after.size).toBe(before.size);
  });
});

describe("several debt charges of the same customer at the same time", () => {
  it("accepts only what the debt covers, and the balance never goes negative", async () => {
    // Ana owes 4000 (beforeEach). Five charges of 1000 each, each selling a different product so only the customer is shared.
    const supplies = ["s1", "s2", "s3", "s4", "s5"];
    for (const id of supplies.slice(1)) {
      await db.doc(`tenants/${T}/supplies/${id}`).set({ name: `Producto ${id}`, salePriceCents: 4000, stockQuantity: 10, tenantId: T });
    }
    const results = await Promise.all(
      supplies.map((supplyId) =>
        call("POST", "/api/sales", "admin-t", {
          lines: [{ supplyId, quantity: 1 }],
          paymentMethod: "cash",
          customerId: "c1",
          debtPaymentCents: 1000,
        }),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(4);
    expect(statuses.filter((s) => s === 400)).toHaveLength(1);

    const balance = await call("GET", "/api/customers/c1/balance", "admin-t");
    expect(balance.body.balanceCents).toBe(0);
  });
});

describe("paying a debt without a sale", () => {
  const pay = (body: unknown) => call("POST", "/api/customers/c1/payments", "admin-t", body);
  const balance = async () => (await call("GET", "/api/customers/c1/balance", "admin-t")).body.balanceCents;
  const stored = async () => (await db.collection(`tenants/${T}/customerPayments`).get()).size;

  it("refuses more than what is owed and stores nothing, also when it is split", async () => {
    for (const body of [
      { amountCents: 4001, method: "cash" },
      { payments: [{ method: "cash", amountCents: 4000 }, { method: "transfer", amountCents: 1 }] },
    ]) {
      const res = await pay(body);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("DEBT_ALREADY_PAID");
    }
    expect(await stored()).toBe(0);
    expect(await balance()).toBe(4000);
  });

  it("names the reason with the same code when the debt is charged with a sale", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: "s1", quantity: 1 }],
      paymentMethod: "cash",
      customerId: "c1",
      debtPaymentCents: 4001,
    });
    expect(res.body.code).toBe("DEBT_ALREADY_PAID");
  });

  it("accepts exactly what is owed, and nothing after that", async () => {
    expect((await pay({ amountCents: 4000, method: "cash" })).status).toBe(201);
    expect(await balance()).toBe(0);
    expect((await pay({ amountCents: 1, method: "cash" })).status).toBe(409);
  });

  it("collects the same debt only once when two counters charge it at the same time", async () => {
    const results = await Promise.all([1, 2, 3].map(() => pay({ amountCents: 4000, method: "cash" })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await balance()).toBe(0);
  });

  it("collects the debt only once when one counter charges it alone and the other one with a sale", async () => {
    const [alone, withSale] = await Promise.all([
      pay({ amountCents: 4000, method: "cash" }),
      call("POST", "/api/sales", "admin-t", {
        lines: [{ supplyId: "s1", quantity: 1 }],
        paymentMethod: "cash",
        customerId: "c1",
        debtPaymentCents: 4000,
      }),
    ]);
    expect([alone.status, withSale.status].filter((status) => status === 201)).toHaveLength(1);
    expect(await balance()).toBe(0);
  });
});
