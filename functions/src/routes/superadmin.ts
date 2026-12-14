import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import {
  createTenant,
  listTenants,
  type TenantAuth,
  type TenantInput,
} from "../repositories/tenantRepository.js";
import { invalid, parseText } from "./validation.js";

// Lowercase letters, digits and dashes; 3 to 40 characters; no leading or trailing dash.
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseTenant(body: Record<string, unknown>): TenantInput {
  const slug = parseText(body.slug, "slug", true) as string;
  if (!SLUG.test(slug)) invalid("slug must be 3-40 lowercase letters, digits or dashes");
  const adminEmail = parseText(body.adminEmail, "adminEmail", true) as string;
  if (!EMAIL.test(adminEmail)) invalid("adminEmail is not a valid email");
  return {
    slug,
    name: parseText(body.name, "name", true) as string,
    adminName: parseText(body.adminName, "adminName", true) as string,
    adminEmail,
  };
}

// Mounted under /api/superadmin, which already requires a superadmin token.
export function superadminRoutes(db: Firestore, auth: TenantAuth): Router {
  const router = Router();

  router.get("/tenants", async (_req, res) => {
    res.json(await listTenants(db));
  });

  router.post("/tenants", async (req, res) => {
    const created = await createTenant(db, auth, parseTenant(req.body ?? {}));
    res.status(201).json(created);
  });

  return router;
}
