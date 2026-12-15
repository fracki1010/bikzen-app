import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createSupply } from "../../src/repositories/supplyRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-sales";

const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", tenantId: T, role: "admin" },
  "staff-t": { uid: "u-staff", tenantId: T, role: "staff" },
};

let db: Firestore;
let server: Server;
let base: string;
let cable: string;
let grip: string;
let unpriced: string;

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

async function stockOf(id: string) {
  return (await db.doc(`tenants/${T}/supplies/${id}`).get()).data()?.stockQuantity as number;
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-sales" });
  db = getFirestore();
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T));
  cable = await createSupply(db, T, { name: "Cable de freno", unit: "unit", unitCostCents: 300, stockQuantity: 5, salePriceCents: 900 });
  grip = await createSupply(db, T, { name: "Puño", unit: "unit", unitCostCents: 200, stockQuantity: 2.5, salePriceCents: 450 });
  unpriced = await createSupply(db, T, { name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 4 });
  // Sales need an open cash session; each test starts with one open.
  const opened = await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1000 });
  expect(opened.status).toBe(201);
});

describe("counter sales", () => {
  it("sells supplies: stock goes down, the total is computed, and a sale movement is written", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      paymentMethod: "cash",
      lines: [
        { supplyId: cable, quantity: 2 },
        { supplyId: grip, quantity: 1.5 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(900 * 2 + Math.round(450 * 1.5));

    expect(await stockOf(cable)).toBe(3);
    expect(await stockOf(grip)).toBe(1);

    const sale = (await db.doc(`tenants/${T}/sales/${res.body.id}`).get()).data();
    expect(sale?.paymentMethod).toBe("cash");
    expect(sale?.lines).toHaveLength(2);
    expect(sale?.lines[0]).toMatchObject({ supplyId: cable, name: "Cable de freno", quantity: 2, unitPriceCents: 900, lineTotalCents: 1800 });

    const movements = await db.collection(`tenants/${T}/supplyMovements`).where("saleId", "==", res.body.id).get();
    expect(movements.docs.map((d) => d.data().type).sort()).toEqual(["sale", "sale"]);
  });

  it("refuses the whole sale when one line lacks stock, and changes nothing", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      paymentMethod: "card",
      lines: [
        { supplyId: cable, quantity: 1 },
        { supplyId: grip, quantity: 3 },
      ],
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("INSUFFICIENT_STOCK");
    expect(await stockOf(cable)).toBe(5);
    expect(await stockOf(grip)).toBe(2.5);
    const sales = await db.collection(`tenants/${T}/sales`).get();
    expect(sales.size).toBe(0);
  });

  it("refuses a supply without a sale price", async () => {
    const res = await call("POST", "/api/sales", "admin-t", {
      paymentMethod: "transfer",
      lines: [{ supplyId: unpriced, quantity: 1 }],
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain("has no sale price");
    expect(await stockOf(unpriced)).toBe(4);
  });

  it("validates the sale shape", async () => {
    const empty = await call("POST", "/api/sales", "admin-t", { paymentMethod: "cash", lines: [] });
    expect(empty.status).toBe(400);

    const zero = await call("POST", "/api/sales", "admin-t", { paymentMethod: "cash", lines: [{ supplyId: cable, quantity: 0 }] });
    expect(zero.status).toBe(400);

    const badPayment = await call("POST", "/api/sales", "admin-t", { paymentMethod: "crypto", lines: [{ supplyId: cable, quantity: 1 }] });
    expect(badPayment.status).toBe(400);

    const repeated = await call("POST", "/api/sales", "admin-t", {
      paymentMethod: "cash",
      lines: [
        { supplyId: cable, quantity: 1 },
        { supplyId: cable, quantity: 1 },
      ],
    });
    expect(repeated.status).toBe(400);
  });

  it("refuses a sale while the cash session is closed", async () => {
    await db.doc(`tenants/${T}/cashSessions/${(await db.collection(`tenants/${T}/cashSessions`).get()).docs[0]!.id}`).update({ status: "closed" });
    const res = await call("POST", "/api/sales", "admin-t", {
      paymentMethod: "cash",
      lines: [{ supplyId: cable, quantity: 1 }],
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("CASH_CLOSED");
    expect(await stockOf(cable)).toBe(5);
  });

  it("refuses staff: the counter is admin only", async () => {
    const res = await call("POST", "/api/sales", "staff-t", {
      paymentMethod: "cash",
      lines: [{ supplyId: cable, quantity: 1 }],
    });
    expect(res.status).toBe(403);
    expect(await stockOf(cable)).toBe(5);
  });

  it("supplies carry their sale price; null takes it off the counter", async () => {
    const patch = await call("PATCH", `/api/supplies/${cable}`, "admin-t", { salePriceCents: null });
    expect(patch.status).toBe(200);
    const sold = await call("POST", "/api/sales", "admin-t", { paymentMethod: "cash", lines: [{ supplyId: cable, quantity: 1 }] });
    expect(sold.status).toBe(400);

    const list = await call("GET", "/api/supplies", "admin-t");
    expect(list.body.find((s: { id: string }) => s.id === grip).salePriceCents).toBe(450);
  });
});

describe("account and mercadopago sales", () => {
  async function customer(): Promise<string> {
    return (await call("POST", "/api/customers", "admin-t", { name: "Ana", phone: "3511234567" })).body.id as string;
  }
  const line = () => [{ supplyId: cable, quantity: 1 }];

  it("accepts mercadopago and stores a null customer", async () => {
    const res = await call("POST", "/api/sales", "admin-t", { paymentMethod: "mercadopago", lines: line() });
    expect(res.status).toBe(201);
    expect((await db.doc(`tenants/${T}/sales/${res.body.id}`).get()).data()?.customerId).toBeNull();
  });

  it("refuses an account sale without a customer (400) or with an unknown one (404)", async () => {
    const missing = await call("POST", "/api/sales", "admin-t", { paymentMethod: "account", lines: line() });
    expect(missing.status).toBe(400);
    const unknown = await call("POST", "/api/sales", "admin-t", { paymentMethod: "account", customerId: "nope", lines: line() });
    expect(unknown.status).toBe(404);
    expect(await stockOf(cable)).toBe(5);
  });

  it("stores the customer on an account sale", async () => {
    const id = await customer();
    const res = await call("POST", "/api/sales", "admin-t", { paymentMethod: "account", customerId: id, lines: line() });
    expect(res.status).toBe(201);
    expect((await db.doc(`tenants/${T}/sales/${res.body.id}`).get()).data()).toMatchObject({ paymentMethod: "account", customerId: id });
  });

  it("still needs an open cash session", async () => {
    const id = await customer();
    await call("POST", "/api/cash/close", "admin-t", { countedCents: 1000 });
    const res = await call("POST", "/api/sales", "admin-t", { paymentMethod: "account", customerId: id, lines: line() });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("CASH_CLOSED");
  });
});
