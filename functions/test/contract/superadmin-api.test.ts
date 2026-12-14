import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createApp, type AuthUser } from "../../src/app";
import { createTenant } from "../../src/repositories/tenantRepository";
import { fakeTenantAuth } from "../support/fakeTenantAuth";

// Emulator project separate from the other contract suites.
const USERS: Record<string, AuthUser> = {
  "superadmin": { uid: "u-super", superadmin: true },
  "admin-shop": { uid: "u-admin-shop", tenantId: "t-shop", role: "admin" },
  "staff-shop": { uid: "u-staff-shop", tenantId: "t-shop", role: "staff" },
};

const SLUGS = ["alta-nueva", "alta-doble", "t-shop-legacy", "alta-mail", "t-shop"];

let db: Firestore;
let server: Server;
let base: string;
let auth: ReturnType<typeof fakeTenantAuth>;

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

const validBody = {
  name: "Taller Central",
  slug: "alta-nueva",
  adminName: "Martín Gómez",
  adminEmail: "martin@taller.test",
};

beforeAll(async () => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-superadmin" });
  db = getFirestore();
  auth = fakeTenantAuth();
  server = createApp({ db, verifyToken, auth }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  for (const slug of SLUGS) await db.recursiveDelete(db.collection("tenants").doc(slug));
  auth.users.clear();
});

describe("superadmin tenant API", () => {
  it("refuses requests without a token", async () => {
    expect((await call("GET", "/api/superadmin/tenants")).status).toBe(401);
  });

  it("refuses shop admins: the superadmin area is not a shop role", async () => {
    const res = await call("GET", "/api/superadmin/tenants", "admin-shop");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  it("refuses a superadmin-only account on shop routes", async () => {
    const res = await call("GET", "/api/customers", "superadmin");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  it("creates a company, its first admin and a password setup link", async () => {
    const created = await call("POST", "/api/superadmin/tenants", "superadmin", validBody);
    expect(created.status).toBe(201);
    expect(created.body.id).toBe("alta-nueva");
    expect(created.body.passwordSetupLink).toContain("example.test/reset");

    const registry = await db.doc("tenants/alta-nueva").get();
    expect(registry.exists).toBe(true);
    expect(registry.data()?.name).toBe("Taller Central");

    const adminUser = [...auth.users.values()].find((u) => u.email === "martin@taller.test");
    expect(adminUser?.claims).toEqual({ tenantId: "alta-nueva", role: "admin" });

    const list = await call("GET", "/api/superadmin/tenants", "superadmin");
    expect(list.status).toBe(200);
    expect(list.body.map((t: { id: string }) => t.id)).toContain("alta-nueva");
  });

  it("rejects an identifier that is already a company", async () => {
    await call("POST", "/api/superadmin/tenants", "superadmin", validBody);
    const again = await call("POST", "/api/superadmin/tenants", "superadmin", {
      ...validBody,
      adminEmail: "otro@taller.test",
    });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("DUPLICATE");
  });

  it("rejects an identifier that already holds data from a company created before the registry", async () => {
    await db.doc("tenants/t-shop-legacy/customers/c1").set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true });
    const res = await call("POST", "/api/superadmin/tenants", "superadmin", {
      ...validBody,
      slug: "t-shop-legacy",
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("DUPLICATE");
    await db.recursiveDelete(db.collection("tenants").doc("t-shop-legacy"));
  });

  it("rejects an admin email that already has an account, and leaves no company behind", async () => {
    await call("POST", "/api/superadmin/tenants", "superadmin", { ...validBody, slug: "alta-mail" });
    const res = await call("POST", "/api/superadmin/tenants", "superadmin", {
      ...validBody,
      slug: "alta-doble",
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("DUPLICATE");
    expect((await db.doc("tenants/alta-doble").get()).exists).toBe(false);
  });

  it("validates the identifier and the fields", async () => {
    const badSlug = await call("POST", "/api/superadmin/tenants", "superadmin", { ...validBody, slug: "Taller Central" });
    expect(badSlug.status).toBe(400);
    expect(badSlug.body.code).toBe("VALIDATION");

    const missingName = await call("POST", "/api/superadmin/tenants", "superadmin", { ...validBody, name: "" });
    expect(missingName.status).toBe(400);

    const badEmail = await call("POST", "/api/superadmin/tenants", "superadmin", { ...validBody, adminEmail: "no-es-mail" });
    expect(badEmail.status).toBe(400);
  });
});

describe("superadmin company edits", () => {
  it("edits the name and the admin name, and keeps the identifier and email", async () => {
    await call("POST", "/api/superadmin/tenants", "superadmin", validBody);
    const res = await call("PATCH", "/api/superadmin/tenants/alta-nueva", "superadmin", { name: "Taller Central 2" });
    expect(res.status).toBe(204);

    const list = await call("GET", "/api/superadmin/tenants", "superadmin");
    const row = list.body.find((t: { id: string }) => t.id === "alta-nueva");
    expect(row.name).toBe("Taller Central 2");
    expect(row.adminEmail).toBe("martin@taller.test");
    expect(row.active).toBe(true);
  });

  it("deactivates a company: its shop API is refused until it is reactivated", async () => {
    await db.doc("tenants/t-shop").set({ name: "Shop", adminName: "Ana", adminEmail: "ana@shop.test", active: true, createdAt: "2026-12-01T00:00:00.000Z" });

    expect((await call("GET", "/api/customers", "admin-shop")).status).toBe(200);

    const off = await call("PATCH", "/api/superadmin/tenants/t-shop", "superadmin", { active: false });
    expect(off.status).toBe(204);
    const blocked = await call("GET", "/api/customers", "admin-shop");
    expect(blocked.status).toBe(403);
    expect(blocked.body.message).toBe("Company is inactive");

    const list = await call("GET", "/api/superadmin/tenants", "superadmin");
    expect(list.body.find((t: { id: string }) => t.id === "t-shop").active).toBe(false);

    expect((await call("PATCH", "/api/superadmin/tenants/t-shop", "superadmin", { active: true })).status).toBe(204);
    expect((await call("GET", "/api/customers", "admin-shop")).status).toBe(200);
  });

  it("refuses an empty patch, a non-boolean active and an unknown company", async () => {
    await call("POST", "/api/superadmin/tenants", "superadmin", validBody);

    const empty = await call("PATCH", "/api/superadmin/tenants/alta-nueva", "superadmin", {});
    expect(empty.status).toBe(400);

    const badActive = await call("PATCH", "/api/superadmin/tenants/alta-nueva", "superadmin", { active: "no" });
    expect(badActive.status).toBe(400);

    const missing = await call("PATCH", "/api/superadmin/tenants/no-existe", "superadmin", { name: "X" });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("NOT_FOUND");
  });

  it("refuses edits from a shop admin", async () => {
    await call("POST", "/api/superadmin/tenants", "superadmin", validBody);
    expect((await call("PATCH", "/api/superadmin/tenants/alta-nueva", "admin-shop", { name: "X" })).status).toBe(403);
  });
});

describe("createTenant rollback", () => {
  it("removes the company and the new admin when the claims cannot be set", async () => {
    const failing = fakeTenantAuth({ failClaims: true });
    await expect(createTenant(db, failing, { ...validBody, slug: "alta-mail" })).rejects.toThrow("claims failed");
    expect((await db.doc("tenants/alta-mail").get()).exists).toBe(false);
    expect(failing.users.size).toBe(0);
  });
});
