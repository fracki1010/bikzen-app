import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createSupply } from "../../src/repositories/supplyRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-cash";

const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", tenantId: T, role: "admin", name: "Franco" },
  "staff-t": { uid: "u-staff", tenantId: T, role: "staff" },
};

let db: Firestore;
let server: Server;
let base: string;
let cable: string;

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
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-cash" });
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
});

describe("cash session", () => {
  it("opens a session, sells, and closes with the difference against expected cash", async () => {
    const opened = await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1000 });
    expect(opened.status).toBe(201);

    const current = await call("GET", "/api/cash/current", "admin-t");
    expect(current.body.session.status).toBe("open");
    expect(current.body.expectedCents).toBe(1000);

    // Two cash cables (1800) and one card sale: only the cash counts for the drawer.
    await call("POST", "/api/sales", "admin-t", { paymentMethod: "cash", lines: [{ supplyId: cable, quantity: 2 }] });
    await call("POST", "/api/sales", "admin-t", { paymentMethod: "card", lines: [{ supplyId: cable, quantity: 1 }] });

    const midday = await call("GET", "/api/cash/current", "admin-t");
    expect(midday.body.cashSalesCents).toBe(1800);
    expect(midday.body.expectedCents).toBe(2800);

    const closed = await call("POST", "/api/cash/close", "admin-t", { countedCents: 2500 });
    expect(closed.status).toBe(200);
    expect(closed.body).toMatchObject({
      status: "closed",
      openingCents: 1000,
      expectedCents: 2800,
      countedCents: 2500,
      differenceCents: -300,
    });

    expect((await call("GET", "/api/cash/current", "admin-t")).body).toBeNull();
  });

  it("refuses a second open session while one is open", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const second = await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("CASH_ALREADY_OPEN");
  });

  it("refuses to close when no session is open", async () => {
    const res = await call("POST", "/api/cash/close", "admin-t", { countedCents: 0 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("CASH_CLOSED");
  });

  it("validates amounts as whole cents, zero or more", async () => {
    for (const bad of [-1, 1.5, "10", null]) {
      const res = await call("POST", "/api/cash/sessions", "admin-t", { openingCents: bad });
      expect(res.status).toBe(400);
    }
    const close = await call("POST", "/api/cash/close", "admin-t", { countedCents: -5 });
    expect(close.status).toBe(400);
  });

  it("refuses staff: the drawer is admin only", async () => {
    expect((await call("GET", "/api/cash/current", "staff-t")).status).toBe(403);
    expect((await call("POST", "/api/cash/sessions", "staff-t", { openingCents: 0 })).status).toBe(403);
    expect((await call("POST", "/api/cash/close", "staff-t", { countedCents: 0 })).status).toBe(403);
  });
});

describe("purchases paid from the drawer", () => {
  it("records the expense in the open session and lowers the expected cash", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 5000 });
    const bought = await call("POST", `/api/supplies/${cable}/purchases`, "admin-t", {
      quantity: 4,
      totalCostCents: 1200,
      supplier: "  Proveedor Centro  ",
      paidFromCash: true,
    });
    expect(bought.status).toBe(201);

    const current = await call("GET", "/api/cash/current", "admin-t");
    expect(current.body.expensesCents).toBe(1200);
    expect(current.body.expectedCents).toBe(3800);

    const movement = await db.doc(`tenants/${T}/supplyMovements/${bought.body.id}`).get();
    expect(movement.data()).toMatchObject({ type: "purchase", supplier: "Proveedor Centro", paidFromCash: true });
  });

  it("closes with the expense counted: a difference of zero when the drawer matches", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 5000 });
    await call("POST", `/api/supplies/${cable}/purchases`, "admin-t", { quantity: 4, totalCostCents: 1200, paidFromCash: true });
    const closed = await call("POST", "/api/cash/close", "admin-t", { countedCents: 3800 });
    expect(closed.body).toMatchObject({ expectedCents: 3800, differenceCents: 0 });
  });

  it("records a pending expense when no session is open, without blocking the purchase", async () => {
    const bought = await call("POST", `/api/supplies/${cable}/purchases`, "admin-t", {
      quantity: 2,
      totalCostCents: 600,
      paidFromCash: true,
    });
    expect(bought.status).toBe(201);
    expect((await db.doc(`tenants/${T}/supplies/${cable}`).get()).data()?.stockQuantity).toBe(7);

    const expenses = await db.collection(`tenants/${T}/cashMovements`).get();
    expect(expenses.docs).toHaveLength(1);
    expect(expenses.docs[0]!.data()).toMatchObject({ status: "pending", cashSessionId: null, amountCents: 600 });
  });

  it("writes no expense when the purchase is not paid from the drawer", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1000 });
    await call("POST", `/api/supplies/${cable}/purchases`, "admin-t", { quantity: 1, totalCostCents: 300 });
    expect((await db.collection(`tenants/${T}/cashMovements`).get()).size).toBe(0);
    expect((await call("GET", "/api/cash/current", "admin-t")).body.expensesCents).toBe(0);
  });

  it("validates paidFromCash and supplier", async () => {
    const badFlag = await call("POST", `/api/supplies/${cable}/purchases`, "admin-t", { quantity: 1, totalCostCents: 1, paidFromCash: "yes" });
    expect(badFlag.status).toBe(400);
    const longName = await call("POST", `/api/supplies/${cable}/purchases`, "admin-t", {
      quantity: 1,
      totalCostCents: 1,
      supplier: "x".repeat(121),
    });
    expect(longName.status).toBe(400);
  });
});

describe("assigning pending expenses", () => {
  async function pendingId(): Promise<string> {
    await call("POST", `/api/supplies/${cable}/purchases`, "admin-t", { quantity: 2, totalCostCents: 600, paidFromCash: true });
    const list = await call("GET", "/api/cash/expenses/pending", "admin-t");
    expect(list.body).toHaveLength(1);
    return list.body[0].id as string;
  }

  it("lists pending expenses and attaches one to the open session", async () => {
    const id = await pendingId();
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 5000 });

    const assigned = await call("POST", `/api/cash/expenses/${id}/assign`, "admin-t");
    expect(assigned.status).toBe(204);

    expect((await call("GET", "/api/cash/expenses/pending", "admin-t")).body).toHaveLength(0);
    const current = await call("GET", "/api/cash/current", "admin-t");
    expect(current.body.expensesCents).toBe(600);
    expect(current.body.expectedCents).toBe(4400);
  });

  it("refuses assignment while no cash session is open", async () => {
    const id = await pendingId();
    const res = await call("POST", `/api/cash/expenses/${id}/assign`, "admin-t");
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("CASH_CLOSED");
  });

  it("refuses to assign an expense twice", async () => {
    const id = await pendingId();
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    await call("POST", `/api/cash/expenses/${id}/assign`, "admin-t");
    const again = await call("POST", `/api/cash/expenses/${id}/assign`, "admin-t");
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("ALREADY_ASSIGNED");
  });

  it("returns 404 for an unknown expense and refuses staff", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    expect((await call("POST", "/api/cash/expenses/nope/assign", "admin-t")).status).toBe(404);
    expect((await call("GET", "/api/cash/expenses/pending", "staff-t")).status).toBe(403);
  });
});


describe("customer payments and expense types in expected cash", () => {
  async function customer(): Promise<string> {
    const res = await call("POST", "/api/customers", "admin-t", { name: "Ana", phone: "3511234567" });
    return res.body.id as string;
  }

  it("adds cash payments, ignores transfer and mercadopago ones, and subtracts only expenses", async () => {
    const id = await customer();
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1000 });
    await call("POST", "/api/sales", "admin-t", { paymentMethod: "account", customerId: id, lines: [{ supplyId: cable, quantity: 3 }] });
    await call("POST", `/api/customers/${id}/payments`, "admin-t", { amountCents: 500, method: "cash" });
    await call("POST", `/api/customers/${id}/payments`, "admin-t", { amountCents: 700, method: "transfer" });
    await call("POST", `/api/customers/${id}/payments`, "admin-t", { amountCents: 900, method: "mercadopago" });
    // A movement of another type must not be subtracted.
    await db.collection(`tenants/${T}/cashMovements`).add({ type: "income", amountCents: 4000, cashSessionId: (await call("GET", "/api/cash/current", "admin-t")).body.session.id, status: "assigned", createdAt: "x", tenantId: T });

    const current = await call("GET", "/api/cash/current", "admin-t");
    expect(current.body.cashPaymentsCents).toBe(500);
    expect(current.body.expensesCents).toBe(0);
    expect(current.body.expectedCents).toBe(1500);

    const closed = await call("POST", "/api/cash/close", "admin-t", { countedCents: 1500 });
    expect(closed.body).toMatchObject({ expectedCents: 1500, differenceCents: 0 });
  });
});

describe("cash sessions list and detail", () => {
  it("lists sessions newest first and returns the detail with totals by method", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 100 });
    await call("POST", "/api/cash/close", "admin-t", { countedCents: 100 });
    const second = await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 200 });
    await call("POST", "/api/sales", "admin-t", { paymentMethod: "cash", lines: [{ supplyId: cable, quantity: 1 }] });
    await call("POST", "/api/sales", "admin-t", { paymentMethod: "mercadopago", lines: [{ supplyId: cable, quantity: 2 }] });
    await call("POST", `/api/supplies/${cable}/purchases`, "admin-t", { quantity: 1, totalCostCents: 300, paidFromCash: true });

    const list = await call("GET", "/api/cash/sessions", "admin-t");
    expect(list.status).toBe(200);
    expect(list.body.items.map((s: any) => s.openingCents)).toEqual([200, 100]);
    expect(list.body.nextCursor).toBeNull();

    const detail = await call("GET", `/api/cash/sessions/${second.body.id}`, "admin-t");
    expect(detail.status).toBe(200);
    expect(detail.body.session).toMatchObject({ id: second.body.id, status: "open" });
    expect(detail.body.salesByMethod).toEqual({ cash: 900, mercadopago: 1800 });
    expect(detail.body.sales).toHaveLength(2);
    expect(detail.body.expenses).toHaveLength(1);
    expect(detail.body.expenses[0].amountCents).toBe(300);
    expect(detail.body.customerPayments).toEqual([]);
  });

  it("returns 404 for an unknown session and 403 for staff", async () => {
    expect((await call("GET", "/api/cash/sessions/nope", "admin-t")).status).toBe(404);
    expect((await call("GET", "/api/cash/sessions", "staff-t")).status).toBe(403);
    expect((await call("GET", "/api/cash/sessions/x", "staff-t")).status).toBe(403);
  });
});

describe("cash adjustments", () => {
  it("adds ingresos and egresos to the expected cash and keeps the reason", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1000 });
    expect((await call("POST", "/api/cash/adjustments", "admin-t", { direction: "in", amountCents: 500, reason: "Cambio extra" })).status).toBe(201);
    expect((await call("POST", "/api/cash/adjustments", "admin-t", { direction: "out", amountCents: 200, reason: "Propina" })).status).toBe(201);

    const current = await call("GET", "/api/cash/current", "admin-t");
    expect(current.body.adjustmentsCents).toBe(300);
    expect(current.body.expectedCents).toBe(1300);

    const detail = await call("GET", `/api/cash/sessions/${current.body.session.id}`, "admin-t");
    expect(detail.body.adjustments.map((a: any) => [a.direction, a.amountCents, a.reason])).toEqual([
      ["in", 500, "Cambio extra"],
      ["out", 200, "Propina"],
    ]);
  });

  it("refuses adjustments without a reason, with a bad amount, or while the drawer is closed", async () => {
    expect((await call("POST", "/api/cash/adjustments", "admin-t", { direction: "in", amountCents: 500, reason: "  " })).status).toBe(400);
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    for (const bad of [{ direction: "in", amountCents: 0, reason: "x" }, { direction: "up", amountCents: 5, reason: "x" }, { direction: "in", amountCents: 5, reason: "" }]) {
      expect((await call("POST", "/api/cash/adjustments", "admin-t", bad)).status).toBe(400);
    }
    await call("POST", "/api/cash/close", "admin-t", { countedCents: 0 });
    const closed = await call("POST", "/api/cash/adjustments", "admin-t", { direction: "in", amountCents: 5, reason: "x" });
    expect(closed.status).toBe(409);
    expect(closed.body.code).toBe("CASH_CLOSED");
  });

  it("counts adjustments in the difference at close", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1000 });
    await call("POST", "/api/cash/adjustments", "admin-t", { direction: "out", amountCents: 400, reason: "Retiro" });
    const closed = await call("POST", "/api/cash/close", "admin-t", { countedCents: 600 });
    expect(closed.body).toMatchObject({ expectedCents: 600, differenceCents: 0 });
  });

  it("refuses amounts that are not safe, bounded whole cents", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    // oxlint-disable-next-line no-loss-of-precision -- an unsafe integer is the case under test
    for (const bad of [1e300, 9007199254740993, 1_000_000_000_001]) {
      expect((await call("POST", "/api/cash/adjustments", "admin-t", { direction: "in", amountCents: bad, reason: "x" })).status).toBe(400);
    }
  });

  it("refuses staff", async () => {
    expect((await call("POST", "/api/cash/adjustments", "staff-t", { direction: "in", amountCents: 5, reason: "x" })).status).toBe(403);
  });
});

describe("cash sessions filters", () => {
  it("filters by status and pages with the cursor", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1 });
    await call("POST", "/api/cash/close", "admin-t", { countedCents: 1 });
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 2 });
    await call("POST", "/api/cash/close", "admin-t", { countedCents: 2 });
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 3 });

    const closed = await call("GET", "/api/cash/sessions?status=closed", "admin-t");
    expect(closed.body.items.map((s: any) => s.status)).toEqual(["closed", "closed"]);

    const first = await call("GET", "/api/cash/sessions?limit=2", "admin-t");
    expect(first.body.items).toHaveLength(2);
    expect(first.body.nextCursor).not.toBeNull();
    const second = await call("GET", `/api/cash/sessions?limit=2&cursor=${encodeURIComponent(first.body.nextCursor)}`, "admin-t");
    expect(second.body.items).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();
  });

  it("filters by calendar dates in Argentina time and rejects bad parameters", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1 });
    const today = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    const inRange = await call("GET", `/api/cash/sessions?from=${today}&to=${today}`, "admin-t");
    expect(inRange.body.items).toHaveLength(1);
    const outOfRange = await call("GET", "/api/cash/sessions?from=2001-01-01&to=2001-01-31", "admin-t");
    expect(outOfRange.body.items).toHaveLength(0);

    for (const bad of ["status=all", "from=2026-13-40", "from=2026-02-31", "limit=0", "limit=51", "cursor=nope"]) {
      expect((await call("GET", `/api/cash/sessions?${bad}`, "admin-t")).status).toBe(400);
    }
  });
});

describe("cash session timeline", () => {
  it("lists every kind of movement with its user, and its cash adds up to the expected cash", async () => {
    await db.doc(`tenants/${T}/customers/c1`).set({ name: "Ana", nameLower: "ana", active: true, tenantId: T });
    await db.doc(`tenants/${T}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", tenantId: T });
    await db.doc(`tenants/${T}/jobs/j1`).set({ bikeId: "b1", totalSaleCents: 2500, lines: [{ name: "Centrado", salePriceCents: 2500 }], tenantId: T });
    const post = async (path: string, body: unknown) => {
      const res = await call("POST", path, "admin-t", body);
      expect(res.status, path).toBe(201);
      return res;
    };
    const session = await post("/api/cash/sessions", { openingCents: 1000 });
    const lines = [{ supplyId: cable, quantity: 1 }];
    await post("/api/sales", { lines, customerId: "c1", payments: [{ method: "cash", amountCents: 100 }, { method: "account", amountCents: 800 }] });
    await post("/api/sales", { lines, customerId: "c1", paymentMethod: "cash", debtPaymentCents: 300 });
    await post("/api/customers/c1/payments", { amountCents: 200, method: "transfer" });
    await post("/api/jobs/j1/charge", { paymentMethod: "cash" });
    await post(`/api/supplies/${cable}/purchases`, { quantity: 1, totalCostCents: 150, paidFromCash: true });
    await post("/api/cash/adjustments", { direction: "out", amountCents: 400, reason: "Retiro" });

    const { body } = await call("GET", `/api/cash/sessions/${session.body.id}`, "admin-t");
    const kinds = body.timeline.map((r: any) => r.kind).sort();
    expect(kinds).toEqual(["adjustment", "debt_payment", "debt_payment", "expense", "job", "sale", "sale", "sale"]);
    expect(body.timeline.every((r: any) => r.user === "Franco")).toBe(true);
    expect(body.timeline.find((r: any) => r.kind === "job").source).toEqual({ type: "job", id: "j1" });

    // What the cash screen shows for each row and for the opened sale.
    expect(body.timeline.find((r: any) => r.kind === "job").description).toBe("Centrado");
    expect(body.timeline.filter((r: any) => r.kind === "debt_payment").map((r: any) => r.description)).toEqual(["Ana", "Ana"]);
    expect(body.sales[0].lines).toEqual([{ name: expect.any(String), quantity: 1, totalCents: 900 }]);

    const current = await call("GET", "/api/cash/current", "admin-t");
    // 1000 + 100 + 900 + 300 + 2500 - 150 - 400
    expect(current.body.expectedCents).toBe(4250);
    expect(1000 + body.totalsByMethod.cash).toBe(4250);
    expect(body.totalsByMethod).toMatchObject({ transfer: 200, account: 800 });
  });
});

describe("closing by payment method", () => {
  async function dayWithTransfers() {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 1000 });
    await db.doc(`tenants/${T}/customers/c1`).set({ name: "Ana", active: true });
    const sell = (body: object) => call("POST", "/api/sales", "admin-t", { lines: [{ supplyId: cable, quantity: 1 }], ...body });
    await sell({ paymentMethod: "transfer" });
    await sell({ paymentMethod: "account", customerId: "c1" });
    const cancelled = await sell({ paymentMethod: "transfer" });
    await call("POST", `/api/sales/${cancelled.body.id}/cancel`, "admin-t", { reason: "Error" });
    const paid = await call("POST", "/api/customers/c1/payments", "admin-t", { method: "transfer", amountCents: 300, origin: "debts" });
    expect(paid.status).toBe(201);
  }

  it("keeps who opened and closed, the note, and the difference of each checked method", async () => {
    await dayWithTransfers();
    // One transfer sale (900) plus a debt payment (300); the cancelled one and the account sale do not count.
    expect((await call("GET", "/api/cash/current", "admin-t")).body.expectedByMethod).toEqual({ transfer: 1200, mercadopago: 0, check: 0, other: 0 });

    const closed = await call("POST", "/api/cash/close", "admin-t", { countedCents: 990, methodCounts: { transfer: 1000 }, note: "  Faltó cambio " });
    expect(closed.status).toBe(200);
    const expected = {
      openedBy: "Franco",
      closedBy: "Franco",
      closingNote: "Faltó cambio",
      expectedCents: 1000,
      differenceCents: -10,
      methodCounts: [
        { method: "transfer", expectedCents: 1200, countedCents: 1000, differenceCents: -200 },
        { method: "mercadopago", expectedCents: 0, countedCents: null, differenceCents: null },
        { method: "check", expectedCents: 0, countedCents: null, differenceCents: null },
        { method: "other", expectedCents: 0, countedCents: null, differenceCents: null },
      ],
    };
    expect(closed.body).toMatchObject(expected);

    const detail = await call("GET", `/api/cash/sessions/${closed.body.id}`, "admin-t");
    expect(detail.body.session).toMatchObject(expected);
    expect(detail.body.timeline.find((r: any) => r.kind === "debt_payment").origin).toBe("debts");

    // A closed session cannot be closed again, so its note and counts stay as they are.
    expect((await call("POST", "/api/cash/close", "admin-t", { countedCents: 0, note: "Otra" })).status).toBe(409);
  });

  it("leaves a cancelled split sale out of every method", async () => {
    await dayWithTransfers();
    const split = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: cable, quantity: 1 }],
      payments: [{ method: "cash", amountCents: 400 }, { method: "mercadopago", amountCents: 500 }],
    });
    const now = async () => {
      const { expectedCents, expectedByMethod } = (await call("GET", "/api/cash/current", "admin-t")).body;
      return { expectedCents, ...expectedByMethod };
    };
    expect(await now()).toEqual({ expectedCents: 1400, transfer: 1200, mercadopago: 500, check: 0, other: 0 });
    expect((await call("POST", `/api/sales/${split.body.id}/cancel`, "admin-t", { reason: "Error" })).status).toBe(200);
    expect(await now()).toEqual({ expectedCents: 1000, transfer: 1200, mercadopago: 0, check: 0, other: 0 });
  });

  it("keeps check and other out of the drawer, each with its own total and count", async () => {
    await dayWithTransfers();
    const sell = (body: object) => call("POST", "/api/sales", "admin-t", { lines: [{ supplyId: cable, quantity: 1 }], ...body });
    expect((await sell({ paymentMethod: "check" })).status).toBe(201);
    expect((await sell({ payments: [{ method: "cash", amountCents: 100 }, { method: "other", amountCents: 800 }] })).status).toBe(201);
    const cancelled = await sell({ paymentMethod: "check" });
    expect((await call("POST", `/api/sales/${cancelled.body.id}/cancel`, "admin-t", { reason: "Error" })).status).toBe(200);
    // A debt charged alone at the counter goes through the customer payment route.
    const debt = await call("POST", "/api/customers/c1/payments", "admin-t", { payments: [{ method: "check", amountCents: 50 }], origin: "counter" });
    expect(debt.status).toBe(201);
    // Not offered when charging a job.
    expect((await call("POST", "/api/jobs/any/charge", "admin-t", { paymentMethod: "check" })).status).toBe(400);

    const { body } = await call("GET", "/api/cash/current", "admin-t");
    expect(body.expectedCents).toBe(1100);
    expect(body.expectedByMethod).toEqual({ transfer: 1200, mercadopago: 0, check: 950, other: 800 });

    const closed = await call("POST", "/api/cash/close", "admin-t", { countedCents: 1100, methodCounts: { check: 900, other: 800 } });
    expect(closed.body.differenceCents).toBe(0);
    expect(closed.body.methodCounts.slice(2)).toEqual([
      { method: "check", expectedCents: 950, countedCents: 900, differenceCents: -50 },
      { method: "other", expectedCents: 800, countedCents: 800, differenceCents: 0 },
    ]);
  });

  it("marks a debt charged with a sale as made at the counter", async () => {
    await dayWithTransfers();
    const sale = await call("POST", "/api/sales", "admin-t", {
      lines: [{ supplyId: cable, quantity: 1 }], paymentMethod: "cash", customerId: "c1", debtPaymentCents: 200,
    });
    expect(sale.status).toBe(201);
    const { id } = (await call("GET", "/api/cash/current", "admin-t")).body.session;
    const { timeline } = (await call("GET", `/api/cash/sessions/${id}`, "admin-t")).body;
    expect(timeline.filter((r: any) => r.kind === "debt_payment").map((r: any) => r.origin)).toEqual(["debts", "counter"]);
  });

  it("closes with only the cash counted, and reads sessions stored before these fields", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const closed = await call("POST", "/api/cash/close", "admin-t", { countedCents: 0 });
    expect(closed.body.closingNote).toBeNull();
    expect(closed.body.methodCounts.map((m: any) => m.countedCents)).toEqual([null, null, null, null]);

    await db.doc(`tenants/${T}/cashSessions/old`).set({ status: "closed", openedAt: "2026-01-01T12:00:00.000Z", openingCents: 5, closedAt: "2026-01-01T20:00:00.000Z", countedCents: 5, expectedCents: 5, differenceCents: 0 });
    expect((await call("GET", "/api/cash/sessions/old", "admin-t")).body.session).toMatchObject({ openedBy: null, closedBy: null, closingNote: null, methodCounts: null });
  });

  it("rejects account or unknown methods, bad amounts, long notes and unknown origins, and leaves the session open", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const bad = [
      { methodCounts: { account: 1 } },
      { methodCounts: { transfer: -1 } },
      { methodCounts: { transfer: 1.5 } },
      { methodCounts: [1] },
      { note: 5 },
      { note: "a".repeat(301) },
    ];
    for (const extra of bad) {
      expect((await call("POST", "/api/cash/close", "admin-t", { countedCents: 0, ...extra })).status, JSON.stringify(extra).slice(0, 40)).toBe(400);
    }
    expect((await call("GET", "/api/cash/current", "admin-t")).body.session.status).toBe("open");
    expect((await call("POST", "/api/customers/c1/payments", "admin-t", { method: "cash", amountCents: 1, origin: "stock" })).status).toBe(400);
  });
});
