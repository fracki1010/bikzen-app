import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createSupply } from "../../src/repositories/supplyRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-accounts";

const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", tenantId: T, role: "admin" },
  "staff-t": { uid: "u-staff", tenantId: T, role: "staff" },
};

let db: Firestore;
let server: Server;
let base: string;
let cable: string;
let ana: string;

const verifyToken = async (token: string) => USERS[token] ?? null;

async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as any };
}

const pay = (amountCents: unknown, method: unknown, id = ana) =>
  call("POST", `/api/customers/${id}/payments`, "admin-t", { amountCents, method });

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-accounts" });
  db = getFirestore();
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T));
  cable = await createSupply(db, T, { name: "Cable", unit: "unit", unitCostCents: 300, stockQuantity: 10, salePriceCents: 900 });
  ana = (await call("POST", "/api/customers", "admin-t", { name: "Ana", phone: "3511234567" })).body.id;
});

describe("customer account balance", () => {
  it("rises with account sales and falls with payments", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    expect((await call("GET", `/api/customers/${ana}/balance`, "admin-t")).body.balanceCents).toBe(0);

    await call("POST", "/api/sales", "admin-t", { paymentMethod: "account", customerId: ana, lines: [{ supplyId: cable, quantity: 2 }] });
    // A cash sale never touches the balance.
    await call("POST", "/api/sales", "admin-t", { paymentMethod: "cash", lines: [{ supplyId: cable, quantity: 1 }] });
    let balance = await call("GET", `/api/customers/${ana}/balance`, "admin-t");
    expect(balance.body.balanceCents).toBe(1800);
    expect(balance.body.recentSales).toHaveLength(1);

    expect((await pay(500, "transfer")).status).toBe(201);
    balance = await call("GET", `/api/customers/${ana}/balance`, "admin-t");
    expect(balance.body.balanceCents).toBe(1300);
    expect(balance.body.recentPayments).toHaveLength(1);

    // The balance is never stored on the customer document.
    expect((await db.doc(`tenants/${T}/customers/${ana}`).get()).data()).not.toHaveProperty("balanceCents");
  });
});

describe("Consumidor final", () => {
  it("appears in the customer list and takes account sales without a named client", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const list = await call("GET", "/api/customers", "admin-t");
    const generic = list.body.find((c: { id: string }) => c.id === "consumidor-final");
    expect(generic?.name).toBe("Consumidor final");

    const sale = await call("POST", "/api/sales", "admin-t", {
      paymentMethod: "account",
      customerId: "consumidor-final",
      lines: [{ supplyId: cable, quantity: 1 }],
    });
    expect(sale.status).toBe(201);
    const balance = await call("GET", "/api/customers/consumidor-final/balance", "admin-t");
    expect(balance.body.balanceCents).toBe(900);
  });

  it("is created once even when several reads race to create it", async () => {
    await Promise.all([call("GET", "/api/customers", "admin-t"), call("GET", "/api/customers", "admin-t")]);
    const docs = await db.collection(`tenants/${T}/customers`).where("isDefault", "==", true).get();
    expect(docs.size).toBe(1);
  });

  it("cannot be renamed, edited or deactivated", async () => {
    await call("GET", "/api/customers", "admin-t");
    const res = await call("PATCH", "/api/customers/consumidor-final", "admin-t", { active: false });
    expect(res.status).toBe(400);
    expect((await db.doc(`tenants/${T}/customers/consumidor-final`).get()).get("active")).toBe(true);
  });
});

describe("customer payments", () => {
  // A payment needs a debt: Ana buys on account first.
  const owe = () => call("POST", "/api/sales", "admin-t", { paymentMethod: "account", customerId: ana, lines: [{ supplyId: cable, quantity: 1 }] });

  it("refuses every payment method while the cash session is closed", async () => {
    const cash = await pay(500, "cash");
    expect(cash.status).toBe(409);
    expect(cash.body.code).toBe("CASH_CLOSED");
    const transfer = await pay(500, "transfer");
    expect(transfer.status).toBe(409);
    expect(transfer.body.code).toBe("CASH_CLOSED");
    expect((await db.collection(`tenants/${T}/customerPayments`).get()).empty).toBe(true);
  });

  it("links a transfer to the open session without counting it as cash", async () => {
    const session = await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    await owe();
    expect((await pay(500, "transfer")).status).toBe(201);
    const stored = (await db.collection(`tenants/${T}/customerPayments`).get()).docs[0]!.data();
    expect(stored).toMatchObject({ customerId: ana, amountCents: 500, method: "transfer", cashSessionId: session.body.id });
    const current = await call("GET", "/api/cash/current", "admin-t");
    expect(current.body.cashPaymentsCents).toBe(0);
  });

  it("links a cash payment to the open session", async () => {
    const session = await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    await owe();
    expect((await pay(500, "cash")).status).toBe(201);
    const stored = (await db.collection(`tenants/${T}/customerPayments`).get()).docs[0]!.data();
    expect(stored.cashSessionId).toBe(session.body.id);
  });

  it("validates the amount and the method, and 404s on an unknown customer", async () => {
    for (const bad of [0, -5, 1.5, "10", null]) expect((await pay(bad, "transfer")).status).toBe(400);
    expect((await pay(100, "card")).status).toBe(400);
    expect((await pay(100, "transfer", "nope")).status).toBe(404);
    expect((await call("GET", "/api/customers/nope/balance", "admin-t")).status).toBe(404);
  });

  it("refuses staff on both routes", async () => {
    expect((await call("POST", `/api/customers/${ana}/payments`, "staff-t", { amountCents: 1, method: "transfer" })).status).toBe(403);
    expect((await call("GET", `/api/customers/${ana}/balance`, "staff-t")).status).toBe(403);
  });
});

describe("split debt payment", () => {
  it("stores one payment per method and lowers the balance by the total", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const sold = await call("POST", "/api/sales", "admin-t", { paymentMethod: "account", customerId: ana, lines: [{ supplyId: cable, quantity: 2 }] });
    expect(sold.status).toBe(201); // balance 1800

    const res = await call("POST", `/api/customers/${ana}/payments`, "admin-t", {
      payments: [
        { method: "cash", amountCents: 1000 },
        { method: "transfer", amountCents: 500 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.ids).toHaveLength(2);
    expect((await call("GET", `/api/customers/${ana}/balance`, "admin-t")).body.balanceCents).toBe(300);
  });

  it("refuses a method repeated in the split and a part without a positive amount", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const repeated = await call("POST", `/api/customers/${ana}/payments`, "admin-t", {
      payments: [
        { method: "cash", amountCents: 100 },
        { method: "cash", amountCents: 200 },
      ],
    });
    expect(repeated.status).toBe(400);
    const zero = await call("POST", `/api/customers/${ana}/payments`, "admin-t", {
      payments: [{ method: "cash", amountCents: 0 }],
    });
    expect(zero.status).toBe(400);
  });
});

describe("customer balances list", () => {
  const sell = (customerId: string, quantity: number) =>
    call("POST", "/api/sales", "admin-t", { paymentMethod: "account", customerId, lines: [{ supplyId: cable, quantity }] });

  it("lists active debtors by balance descending and skips settled or inactive customers", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const bruno = (await call("POST", "/api/customers", "admin-t", { name: "Bruno", phone: "3517654321" })).body.id;
    const clara = (await call("POST", "/api/customers", "admin-t", { name: "Clara", phone: "3519999999" })).body.id;
    const dario = (await call("POST", "/api/customers", "admin-t", { name: "Dario", phone: "3518888888" })).body.id;
    await sell(ana, 1); // 900
    await sell(bruno, 3); // 2700
    await sell(clara, 1);
    await call("POST", `/api/customers/${clara}/payments`, "admin-t", { amountCents: 900, method: "transfer" });
    await sell(dario, 2);
    await call("PATCH", `/api/customers/${dario}`, "admin-t", { active: false });
    await pay(400, "transfer");

    const res = await call("GET", "/api/customers/balances", "admin-t");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: bruno, name: "Bruno", phone: "3517654321", balanceCents: 2700 },
      { id: ana, name: "Ana", phone: "3511234567", balanceCents: 500 },
    ]);
  });

  it("returns an empty list when nobody owes and refuses staff", async () => {
    expect((await call("GET", "/api/customers/balances", "admin-t")).body).toEqual([]);
    expect((await call("GET", "/api/customers/balances", "staff-t")).status).toBe(403);
  });
});
