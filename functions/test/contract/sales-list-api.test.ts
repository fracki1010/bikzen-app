import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-sales-list";
const OTHER = "t-sales-list-other";
const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", tenantId: T, role: "admin" },
  "staff-t": { uid: "u-staff", tenantId: T, role: "staff" },
};

let db: Firestore;
let server: Server;
let base: string;

async function list(query: string, token?: string) {
  const res = await fetch(`${base}/api/sales${query}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

const store = (id: string, data: Record<string, unknown>, tenant = T) => db.doc(`tenants/${tenant}/sales/${id}`).set(data);

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-sales-list" });
  db = getFirestore();
  const verifyToken = async (token: string) => USERS[token] ?? null;
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T));
  await db.recursiveDelete(db.collection("tenants").doc(OTHER));
});

describe("GET /sales", () => {
  it("returns the sales of the period newest first, by Argentine day, and only of the own company", async () => {
    const cash = { paymentMethod: "cash", totalCents: 100, lines: [] };
    // 5 March in Argentina goes from 03:00Z of the 5th to 02:59:59.999Z of the 6th.
    await store("before", { ...cash, createdAt: "2026-03-05T02:59:59.999Z" });
    await store("first", { ...cash, createdAt: "2026-03-05T03:00:00.000Z" });
    await store("last", { ...cash, createdAt: "2026-03-06T02:59:59.999Z" });
    await store("after", { ...cash, createdAt: "2026-03-06T03:00:00.000Z" });
    await store("foreign", { ...cash, createdAt: "2026-03-05T12:00:00.000Z" }, OTHER);

    const res = await list("?from=2026-03-05&to=2026-03-05", "admin-t");
    expect(res.status).toBe(200);
    expect(res.body.sales.map((sale: { id: string }) => sale.id)).toEqual(["last", "first"]);
  });

  it("gives each sale its products with quantity and price, its payment parts and its status", async () => {
    await store("split", {
      createdAt: "2026-03-05T15:00:00.000Z",
      paymentMethod: "mixed",
      payments: [
        { method: "cash", amountCents: 1000 },
        { method: "account", amountCents: 1300 },
      ],
      totalCents: 2300,
      status: "cancelled",
      lines: [
        { kind: "supply", name: "Cable", quantity: 2, unitPriceCents: 900, lineTotalCents: 1800 },
        { kind: "service", description: "Ajuste de frenos", quantity: 1, unitPriceCents: 500, lineTotalCents: 500 },
      ],
    });

    const { body } = await list("?from=2026-03-05&to=2026-03-05", "admin-t");
    expect(body.sales).toEqual([
      {
        id: "split",
        createdAt: "2026-03-05T15:00:00.000Z",
        status: "cancelled",
        totalCents: 2300,
        payments: [
          { method: "cash", amountCents: 1000 },
          { method: "account", amountCents: 1300 },
        ],
        isJob: false,
        lines: [
          { name: "Cable", quantity: 2, unitPriceCents: 900, totalCents: 1800 },
          { name: "Ajuste de frenos", quantity: 1, unitPriceCents: 500, totalCents: 500 },
        ],
      },
    ]);
  });

  it("takes the lines of a job charge from the job, including its discount", async () => {
    await db.doc(`tenants/${T}/jobs/j1`).set({
      lines: [{ serviceId: "s", name: "Service completo", salePriceCents: 5000 }],
      adjustmentCents: -500,
      adjustmentReason: "Cliente frecuente",
    });
    await store("job", { createdAt: "2026-03-05T15:00:00.000Z", paymentMethod: "transfer", totalCents: 4500, lines: [], jobId: "j1" });

    const [sale] = (await list("?from=2026-03-05&to=2026-03-05", "admin-t")).body.sales;
    // Stored before the status and the payment parts existed.
    expect(sale).toMatchObject({ isJob: true, status: "confirmed", payments: [{ method: "transfer", amountCents: 4500 }] });
    expect(sale.lines).toEqual([
      { name: "Service completo", quantity: 1, unitPriceCents: 5000, totalCents: 5000 },
      { name: "Cliente frecuente", quantity: 1, unitPriceCents: -500, totalCents: -500 },
    ]);
  });

  it("rejects a missing, impossible, inverted or too long period", async () => {
    for (const query of ["", "?from=2026-03-05", "?from=2026-02-31&to=2026-03-05", "?from=2026-03-06&to=2026-03-05", "?from=2025-01-01&to=2026-01-02"]) {
      expect((await list(query, "admin-t")).status, query).toBe(400);
    }
    expect((await list("?from=2025-01-01&to=2026-01-01", "admin-t")).status).toBe(200);
  });

  it("is for admins only", async () => {
    expect((await list("?from=2026-03-05&to=2026-03-05", "staff-t")).status).toBe(403);
    expect((await list("?from=2026-03-05&to=2026-03-05")).status).toBe(401);
  });
});
