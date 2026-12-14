import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createService } from "../../src/repositories/serviceRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T1 = "t-job-detail";
const T2 = "t-job-detail-other";

const USERS: Record<string, AuthUser> = {
  "admin-t1": { uid: "u-admin-1", tenantId: T1, role: "admin" },
  "staff-t1": { uid: "u-staff-1", tenantId: T1, role: "staff" },
  "admin-t2": { uid: "u-admin-2", tenantId: T2, role: "admin" },
};

let db: Firestore;
let server: Server;
let base: string;
let serviceId: string;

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
  return { status: res.status, body: parsed as any, text };
}

async function resetTenants() {
  await db.recursiveDelete(db.collection("tenants").doc(T1));
  await db.recursiveDelete(db.collection("tenants").doc(T2));
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-job-detail" });
  db = getFirestore();
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: fakePhotoStorage() }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await resetTenants();
});

beforeEach(async () => {
  await resetTenants();
  await db.doc(`tenants/${T1}/customers/c1`).set({ name: "Ana Pérez", nameLower: "ana pérez", phone: "3511234567", active: true, tenantId: T1 });
  await db.doc(`tenants/${T1}/customers/c2`).set({ name: "Bruno Díaz", nameLower: "bruno díaz", phone: "3510000001", active: true, tenantId: T1 });
  await db.doc(`tenants/${T1}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: "OX-1", tenantId: T1 });
  await db.doc(`tenants/${T1}/bikes/b2`).set({ customerId: "c2", brand: "Canyon", model: "Grail", identifier: null, tenantId: T1 });
  serviceId = await createService(db, T1, {
    name: "Service completo",
    laborCents: 2500,
    marginPercent: 10,
    priceOverrideCents: null,
    recipe: [],
  });
  const job = await call("POST", "/api/bikes/b1/jobs", "staff-t1", {
    serviceIds: [serviceId],
    date: "2026-12-10",
    notes: "dato interno del taller",
  });
  expect(job.status).toBe(201);
});

describe("service description", () => {
  it("a service keeps its client description, shown by staff and returned in the catalog", async () => {
    const created = await call("POST", "/api/services", "admin-t1", {
      name: "Engrase de cadena",
      laborCents: 1000,
      description: "Limpieza y engrase de la cadena",
    });
    expect(created.status).toBe(201);

    const one = await call("GET", `/api/services/${created.body.id}`, "staff-t1");
    expect(one.body.description).toBe("Limpieza y engrase de la cadena");

    const list = await call("GET", "/api/services", "staff-t1");
    expect(list.body.find((s: { id: string }) => s.id === created.body.id).description).toBe("Limpieza y engrase de la cadena");
  });

  it("admin clears a description by sending null", async () => {
    const created = await call("POST", "/api/services", "admin-t1", { name: "Revisión", laborCents: 500, description: "Algo" });
    await call("PATCH", `/api/services/${created.body.id}`, "admin-t1", { description: null });
    const one = await call("GET", `/api/services/${created.body.id}`, "admin-t1");
    expect(one.body.description).toBeNull();
  });
});

describe("job detail", () => {
  it("a job stores the detail written at registration, and staff can edit it later", async () => {
    const created = await call("POST", "/api/bikes/b1/jobs", "staff-t1", {
      serviceIds: [serviceId],
      date: "2026-12-10",
      notes: "interna",
      detail: "Se engrasó la cadena y se cambiaron los piñones",
    });
    expect(created.status).toBe(201);

    const read = await call("GET", `/api/jobs/${created.body.id}`, "staff-t1");
    expect(read.body.detail).toBe("Se engrasó la cadena y se cambiaron los piñones");

    const edited = await call("PATCH", `/api/jobs/${created.body.id}`, "staff-t1", { detail: "Solo engrase" });
    expect(edited.status).toBe(200);
    expect((await call("GET", `/api/jobs/${created.body.id}`, "staff-t1")).body.detail).toBe("Solo engrase");
  });

  it("an empty detail is stored as null, and a missing detail is rejected", async () => {
    const created = await call("POST", "/api/bikes/b1/jobs", "staff-t1", { serviceIds: [serviceId], date: "2026-12-10", detail: "   " });
    expect((await call("GET", `/api/jobs/${created.body.id}`, "staff-t1")).body.detail).toBeNull();

    const missing = await call("PATCH", `/api/jobs/${created.body.id}`, "staff-t1", {});
    expect(missing.status).toBe(400);
    expect(missing.body).toMatchObject({ code: "VALIDATION" });
  });

  it("rejects a detail longer than 2000 characters", async () => {
    const r = await call("POST", "/api/bikes/b1/jobs", "staff-t1", {
      serviceIds: [serviceId],
      date: "2026-12-10",
      detail: "x".repeat(2001),
    });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION" });
  });

  it("patching an unknown job returns NOT_FOUND", async () => {
    const r = await call("PATCH", "/api/jobs/no-such-job", "staff-t1", { detail: "algo" });
    expect(r.status).toBe(404);
  });

  it("the owner link shows the detail of each job and still hides internal notes", async () => {
    await call("POST", "/api/bikes/b1/jobs", "staff-t1", {
      serviceIds: [serviceId],
      date: "2026-12-10",
      notes: "nota interna secreta",
      detail: "Se cambiaron los piñones",
    });
    const link = await call("POST", "/api/bikes/b1/share/regenerate", "staff-t1");
    const pub = await call("GET", `/api/public/share/${link.body.token}`);
    expect(pub.body.jobs.some((j: { detail: string | null }) => j.detail === "Se cambiaron los piñones")).toBe(true);
    expect(pub.text).not.toContain("nota interna secreta");
  });
});
