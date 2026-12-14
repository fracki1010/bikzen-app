import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createSupply } from "../../src/repositories/supplyRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";

const T = "t-cash";

const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", tenantId: T, role: "admin" },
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
  server = createApp({ db, verifyToken, auth: fakeTenantAuth() }).listen(0);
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
