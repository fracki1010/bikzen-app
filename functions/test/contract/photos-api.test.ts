import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { fakeTenantAuth } from "../support/fakeTenantAuth";
import { fakePhotoStorage } from "../support/fakePhotoStorage";

const T = "t-photos";
const OTHER = "t-other";

const USERS: Record<string, AuthUser> = {
  "admin-t": { uid: "u-admin", tenantId: T, role: "admin" },
  "staff-t": { uid: "u-staff", tenantId: T, role: "staff" },
  "admin-other": { uid: "u-other", tenantId: OTHER, role: "admin" },
};

let db: Firestore;
let server: Server;
let base: string;
let storage: ReturnType<typeof fakePhotoStorage>;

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

function photoBody(overrides: Record<string, unknown> = {}) {
  return {
    publicId: `bikzen/${T}/abc123`,
    url: "https://res.cloudinary.com/demo-cloud/image/upload/v1/bikzen/t-photos/abc123.jpg",
    format: "jpg",
    bytes: 250_000,
    bikeId: "bike1",
    jobId: null,
    ...overrides,
  };
}

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-photos" });
  db = getFirestore();
  storage = fakePhotoStorage();
  server = createApp({ db, verifyToken, auth: fakeTenantAuth(), photos: storage }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(T));
  await db.recursiveDelete(db.collection("tenants").doc(OTHER));
  await db.doc(`tenants/${T}/bikes/bike1`).set({ brand: "Test" });
  await db.doc(`tenants/${T}/jobs/job1`).set({ bikeId: "bike1" });
  storage.destroyed.length = 0;
});

describe("upload signature", () => {
  it("returns a signature for the company folder, for admin and staff", async () => {
    const res = await call("POST", "/api/photos/signature", "staff-t");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cloudName: "demo-cloud", apiKey: "demo-key", folder: `bikzen/${T}` });
    expect(res.body.signature).toBe(`sig:bikzen/${T}:${res.body.timestamp}`);
  });
});

describe("registering and reading photos", () => {
  it("registers a photo on a bike and lists it there", async () => {
    const res = await call("POST", "/api/photos", "staff-t", photoBody());
    expect(res.status).toBe(201);

    const list = await call("GET", "/api/photos?bikeId=bike1", "staff-t");
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ id: res.body.id, bikeId: "bike1", jobId: null, format: "jpg" });
    expect(list.body[0].tenantId).toBeUndefined();
  });

  it("a photo can belong to a job and a bike at once", async () => {
    await call("POST", "/api/photos", "admin-t", photoBody({ jobId: "job1" }));
    expect((await call("GET", "/api/photos?jobId=job1", "admin-t")).body).toHaveLength(1);
    expect((await call("GET", "/api/photos?bikeId=bike1", "admin-t")).body).toHaveLength(1);
  });

  it("refuses a public id outside the company folder", async () => {
    const res = await call("POST", "/api/photos", "admin-t", photoBody({ publicId: `bikzen/${OTHER}/abc` }));
    expect(res.status).toBe(400);
  });

  it("refuses a bike or job from another company or missing", async () => {
    expect((await call("POST", "/api/photos", "admin-t", photoBody({ bikeId: "nope" }))).status).toBe(404);
    expect((await call("POST", "/api/photos", "admin-t", photoBody({ bikeId: null, jobId: "nope" }))).status).toBe(404);
  });

  it("validates format, size, the Cloudinary URL and that the photo belongs to something", async () => {
    expect((await call("POST", "/api/photos", "admin-t", photoBody({ format: "gif" }))).status).toBe(400);
    expect((await call("POST", "/api/photos", "admin-t", photoBody({ bytes: 11 * 1024 * 1024 }))).status).toBe(400);
    expect((await call("POST", "/api/photos", "admin-t", photoBody({ url: "https://evil.example/x.jpg" }))).status).toBe(400);
    expect((await call("POST", "/api/photos", "admin-t", photoBody({ bikeId: null, jobId: null }))).status).toBe(400);
  });

  it("lists nothing across companies", async () => {
    await call("POST", "/api/photos", "admin-t", photoBody());
    const other = await call("GET", "/api/photos?bikeId=bike1", "admin-other");
    expect(other.body).toHaveLength(0);
  });
});

describe("deleting photos", () => {
  it("removes the file from Cloudinary and then the record", async () => {
    const created = await call("POST", "/api/photos", "staff-t", photoBody());
    const res = await call("DELETE", `/api/photos/${created.body.id}`, "staff-t");
    expect(res.status).toBe(204);
    expect(storage.destroyed).toEqual([`bikzen/${T}/abc123`]);
    expect((await call("GET", "/api/photos?bikeId=bike1", "staff-t")).body).toHaveLength(0);
  });

  it("keeps the record when Cloudinary refuses the delete", async () => {
    const created = await call("POST", "/api/photos", "staff-t", photoBody());
    const failing = createApp({
      db,
      verifyToken,
      auth: fakeTenantAuth(),
      photos: fakePhotoStorage({ failDestroy: true }),
    });
    const failingServer = failing.listen(0);
    await new Promise<void>((resolve) => failingServer.once("listening", () => resolve()));
    const port = (failingServer.address() as AddressInfo).port;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/photos/${created.body.id}`, {
        method: "DELETE",
        headers: { authorization: "Bearer staff-t" },
      });
      expect(res.status).toBe(502);
      expect((await call("GET", "/api/photos?bikeId=bike1", "staff-t")).body).toHaveLength(1);
    } finally {
      await new Promise<void>((resolve) => failingServer.close(() => resolve()));
    }
  });

  it("another company cannot delete a photo", async () => {
    const created = await call("POST", "/api/photos", "staff-t", photoBody());
    const res = await call("DELETE", `/api/photos/${created.body.id}`, "admin-other");
    expect(res.status).toBe(404);
    expect(storage.destroyed).toHaveLength(0);
  });
});
