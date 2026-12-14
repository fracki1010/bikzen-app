import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-extras";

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
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-job-extras" });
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

describe("quick lines", () => {
  it("a job can be made only of quick lines, and totals include their price and cost", async () => {
    const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", {
      serviceIds: [],
      date: "2026-12-14",
      customLines: [{ name: "Cambio de cámara", salePriceCents: 3000, costCents: 1000 }],
    });
    expect(res.status).toBe(201);
    const job = await jobDoc(res.body.id);
    expect(job.totalSaleCents).toBe(3000);
    expect(job.lines).toEqual([{ serviceId: null, name: "Cambio de cámara", salePriceCents: 3000 }]);
    const costing = await costingDoc(res.body.id);
    expect(costing).toMatchObject({ totalCostCents: 1000, totalProfitCents: 2000 });
  });

  it("the cost of a quick line defaults to zero", async () => {
    const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", {
      serviceIds: [],
      date: "2026-12-14",
      customLines: [{ name: "Limpieza rápida", salePriceCents: 800 }],
    });
    expect(res.status).toBe(201);
    expect((await costingDoc(res.body.id)).totalCostCents).toBe(0);
  });

  it("a job with no services and no quick lines is still refused", async () => {
    const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", { serviceIds: [], date: "2026-12-14" });
    expect(res.status).toBe(400);
  });

  it("validates quick lines", async () => {
    const base = { serviceIds: [], date: "2026-12-14" };
    expect((await call("POST", "/api/bikes/b1/jobs", "staff-t", { ...base, customLines: [{ name: "", salePriceCents: 1 }] })).status).toBe(400);
    expect((await call("POST", "/api/bikes/b1/jobs", "staff-t", { ...base, customLines: [{ name: "x", salePriceCents: 1.5 }] })).status).toBe(400);
    expect((await call("POST", "/api/bikes/b1/jobs", "staff-t", { ...base, customLines: [{ name: "x", salePriceCents: -1 }] })).status).toBe(400);
    expect((await call("POST", "/api/bikes/b1/jobs", "staff-t", { ...base, customLines: "nope" })).status).toBe(400);
  });
});

describe("discount and surcharge on the job total", () => {
  it("a discount lowers the final price and the profit", async () => {
    const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", {
      serviceIds: [],
      date: "2026-12-14",
      customLines: [{ name: "Cambio de cámara", salePriceCents: 3000, costCents: 1000 }],
      adjustmentCents: -500,
      adjustmentReason: "  Cliente habitual ",
    });
    expect(res.status).toBe(201);
    const job = await jobDoc(res.body.id);
    expect(job).toMatchObject({ totalSaleCents: 2500, adjustmentCents: -500, adjustmentReason: "Cliente habitual" });
    expect(await costingDoc(res.body.id)).toMatchObject({ totalCostCents: 1000, totalProfitCents: 1500 });
  });

  it("a surcharge raises the final price and the profit", async () => {
    const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", {
      serviceIds: [],
      date: "2026-12-14",
      customLines: [{ name: "Urgente", salePriceCents: 2000, costCents: 500 }],
      adjustmentCents: 300,
    });
    expect(res.status).toBe(201);
    const job = await jobDoc(res.body.id);
    expect(job).toMatchObject({ totalSaleCents: 2300, adjustmentReason: null });
    expect(await costingDoc(res.body.id)).toMatchObject({ totalProfitCents: 1800 });
  });

  it("refuses a discount that would make the total negative", async () => {
    const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", {
      serviceIds: [],
      date: "2026-12-14",
      customLines: [{ name: "Limpieza", salePriceCents: 1000 }],
      adjustmentCents: -1500,
    });
    expect(res.status).toBe(400);
    expect((await db.collection(`tenants/${T}/jobs`).get()).size).toBe(0);
  });

  it("validates the adjustment", async () => {
    const base = { serviceIds: [], date: "2026-12-14", customLines: [{ name: "x", salePriceCents: 1000 }] };
    expect((await call("POST", "/api/bikes/b1/jobs", "staff-t", { ...base, adjustmentCents: 1.5 })).status).toBe(400);
    expect((await call("POST", "/api/bikes/b1/jobs", "staff-t", { ...base, adjustmentCents: 10, adjustmentReason: "x".repeat(121) })).status).toBe(400);
  });
});

describe("editing pricing of a registered job", () => {
  async function createQuickJob(): Promise<string> {
    const res = await call("POST", "/api/bikes/b1/jobs", "staff-t", {
      serviceIds: [],
      date: "2026-12-14",
      customLines: [{ name: "Cambio de cámara", salePriceCents: 3000, costCents: 1000 }],
    });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  it("admin replaces quick lines and adjustment, and totals and profit follow", async () => {
    const id = await createQuickJob();
    const res = await call("PATCH", `/api/jobs/${id}/pricing`, "admin-t", {
      customLines: [
        { name: "Cambio de cámara", salePriceCents: 3000, costCents: 1000 },
        { name: "Centrado", salePriceCents: 1000, costCents: 200 },
      ],
      adjustmentCents: -500,
      adjustmentReason: "Cliente habitual",
    });
    expect(res.status).toBe(204);

    const job = await jobDoc(id);
    expect(job.totalSaleCents).toBe(3500);
    expect(job.adjustmentCents).toBe(-500);
    expect(job.adjustmentReason).toBe("Cliente habitual");
    expect(job.customLines).toHaveLength(2);
    expect(job.lines.map((l: { name: string }) => l.name)).toEqual(["Cambio de cámara", "Centrado"]);
    expect(await costingDoc(id)).toMatchObject({ totalCostCents: 1200, totalProfitCents: 2300 });
  });

  it("removing the adjustment with an empty body restores the plain total", async () => {
    const id = await createQuickJob();
    await call("PATCH", `/api/jobs/${id}/pricing`, "admin-t", { customLines: [{ name: "x", salePriceCents: 3000, costCents: 1000 }], adjustmentCents: -1000 });
    const res = await call("PATCH", `/api/jobs/${id}/pricing`, "admin-t", { customLines: [{ name: "x", salePriceCents: 3000, costCents: 1000 }] });
    expect(res.status).toBe(204);
    expect((await jobDoc(id)).totalSaleCents).toBe(3000);
  });

  it("staff cannot edit pricing", async () => {
    const id = await createQuickJob();
    const res = await call("PATCH", `/api/jobs/${id}/pricing`, "staff-t", { customLines: [], adjustmentCents: 0 });
    expect(res.status).toBe(403);
    expect((await jobDoc(id)).totalSaleCents).toBe(3000);
  });

  it("refuses a total that would go negative and an unknown job", async () => {
    const id = await createQuickJob();
    const negative = await call("PATCH", `/api/jobs/${id}/pricing`, "admin-t", { customLines: [{ name: "x", salePriceCents: 1000, costCents: 0 }], adjustmentCents: -5000 });
    expect(negative.status).toBe(400);
    const missing = await call("PATCH", "/api/jobs/nope/pricing", "admin-t", { customLines: [], adjustmentCents: 0 });
    expect(missing.status).toBe(404);
  });

  it("admin reads quick lines with their cost; staff cannot read pricing", async () => {
    const id = await createQuickJob();
    const admin = await call("GET", `/api/jobs/${id}/pricing`, "admin-t");
    expect(admin.status).toBe(200);
    expect(admin.body).toEqual({
      customLines: [{ name: "Cambio de cámara", salePriceCents: 3000, costCents: 1000 }],
      adjustmentCents: 0,
      adjustmentReason: null,
    });
    expect((await call("GET", `/api/jobs/${id}/pricing`, "staff-t")).status).toBe(403);
    expect((await call("GET", `/api/jobs/${id}`, "staff-t")).body.lines[0]).not.toHaveProperty("costCents");
  });
});
