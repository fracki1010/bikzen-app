import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-job-charge";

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

async function jobDoc(id: string) {
  return (await db.doc(`tenants/${T}/jobs/${id}`).get()).data()!;
}

async function costingDoc(id: string) {
  return (await db.doc(`tenants/${T}/jobCosting/${id}`).get()).data()!;
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-job-charge" });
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
});

async function newJob(salePriceCents = 3000) {
  const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", {
    serviceIds: [],
    date: "2026-12-14",
    customLines: [{ name: "Cambio de cámara", salePriceCents, costCents: 0 }],
  });
  return res.body.id as string;
}

describe("charging a job", () => {
  it("records the job total as a sale with no stock lines and marks the job charged", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const jobId = await newJob();
    const res = await call("POST", `/api/jobs/${jobId}/charge`, "admin-t", { paymentMethod: "cash" });
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(3000);

    const sale = (await db.doc(`tenants/${T}/sales/${res.body.id}`).get()).data()!;
    expect(sale).toMatchObject({ paymentMethod: "cash", jobId, lines: [], totalCents: 3000, customerId: null });
    expect((await jobDoc(jobId)).chargedSaleId).toBe(res.body.id);

    const detail = await call("GET", `/api/cash/sessions/${sale.cashSessionId}`, "admin-t");
    expect(detail.body.salesByMethod).toEqual({ cash: 3000 });
  });

  it("charges twice is refused, and a closed drawer refuses the charge without marking the job", async () => {
    const jobId = await newJob();
    expect((await call("POST", `/api/jobs/${jobId}/charge`, "admin-t", { paymentMethod: "cash" })).body.code).toBe("CASH_CLOSED");
    expect((await jobDoc(jobId)).chargedSaleId).toBeUndefined();

    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    expect((await call("POST", `/api/jobs/${jobId}/charge`, "admin-t", { paymentMethod: "transfer" })).status).toBe(201);
    const again = await call("POST", `/api/jobs/${jobId}/charge`, "admin-t", { paymentMethod: "transfer" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("DUPLICATE");
  });

  it("a charge to account adds the total to the bike owner's balance", async () => {
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    const jobId = await newJob(4500);
    expect((await call("POST", `/api/jobs/${jobId}/charge`, "admin-t", { paymentMethod: "account" })).status).toBe(201);
    const balance = await call("GET", "/api/customers/c1/balance", "admin-t");
    expect(balance.body.balanceCents).toBe(4500);
  });

  it("refuses staff, unknown jobs and unknown payment methods", async () => {
    const jobId = await newJob();
    expect((await call("POST", `/api/jobs/${jobId}/charge`, "staff-t", { paymentMethod: "cash" })).status).toBe(403);
    await call("POST", "/api/cash/sessions", "admin-t", { openingCents: 0 });
    expect((await call("POST", "/api/jobs/nope/charge", "admin-t", { paymentMethod: "cash" })).status).toBe(404);
    expect((await call("POST", `/api/jobs/${jobId}/charge`, "admin-t", { paymentMethod: "card" })).status).toBe(400);
  });
});
