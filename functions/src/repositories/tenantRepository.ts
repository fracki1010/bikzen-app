import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";

export type TenantAuth = Pick<Auth, "createUser" | "setCustomUserClaims" | "generatePasswordResetLink" | "deleteUser">;

export interface TenantInput {
  slug: string;
  name: string;
  adminName: string;
  adminEmail: string;
}

export interface TenantSummary {
  id: string;
  name: string;
  adminName: string;
  adminEmail: string;
  active: boolean;
  createdAt: string;
}

export interface TenantPatch {
  name?: string;
  adminName?: string;
  active?: boolean;
}

export interface CreatedTenant {
  id: string;
  passwordSetupLink: string;
}

// Registry of companies. Lives outside tenants/{id}/... so client rules never reach it.
const registry = (db: Firestore) => db.collection("tenants");

// A slug is taken when its registry doc exists or when data already sits under it
// (companies created before the registry existed have subcollections and no doc).
async function isSlugTaken(db: Firestore, slug: string): Promise<boolean> {
  const doc = db.doc(`tenants/${slug}`);
  if ((await doc.get()).exists) return true;
  return (await doc.listCollections()).length > 0;
}

export async function listTenants(db: Firestore): Promise<TenantSummary[]> {
  const snap = await registry(db).get();
  return snap.docs
    .map((doc) => {
      const data = doc.data() as Omit<TenantSummary, "id" | "active"> & { active?: boolean };
      // Registry docs without the flag are active: only an explicit false deactivates a company.
      return { id: doc.id, ...data, active: data.active !== false };
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// Editable fields only. The identifier (slug) and the admin's email are not changed here:
// the slug keys all the company's data, and the email is the login of the admin account.
export async function updateTenant(db: Firestore, slug: string, patch: TenantPatch): Promise<void> {
  const ref = registry(db).doc(slug);
  if (!(await ref.get()).exists) throw new ApiError(404, "NOT_FOUND", "Company not found");
  await ref.update({ ...patch, updatedAt: new Date().toISOString() });
}

// Companies that are inactive lose shop access; a missing registry doc (older companies) stays active.
export async function isTenantActive(db: Firestore, slug: string): Promise<boolean> {
  const snap = await registry(db).doc(slug).get();
  return !snap.exists || snap.data()?.active !== false;
}

// Creates the company, then its first admin, then a password setup link for that admin.
// If a later step fails, the earlier ones are undone so no half-created company remains.
export async function createTenant(db: Firestore, auth: TenantAuth, input: TenantInput): Promise<CreatedTenant> {
  if (await isSlugTaken(db, input.slug)) {
    throw new ApiError(409, "DUPLICATE", "A company already uses this identifier");
  }

  const ref = registry(db).doc(input.slug);
  await ref.set({
    name: input.name,
    adminName: input.adminName,
    adminEmail: input.adminEmail,
    createdAt: new Date().toISOString(),
  });

  let uid: string;
  try {
    uid = (await auth.createUser({ email: input.adminEmail, displayName: input.adminName })).uid;
  } catch (error) {
    await ref.delete();
    const code = (error as { code?: string }).code;
    if (code === "auth/email-already-exists") throw new ApiError(409, "DUPLICATE", "That email already has an account");
    if (code === "auth/invalid-email") throw new ApiError(400, "VALIDATION", "adminEmail is not a valid email");
    throw error;
  }

  try {
    await auth.setCustomUserClaims(uid, { tenantId: input.slug, role: "admin" });
    const passwordSetupLink = await auth.generatePasswordResetLink(input.adminEmail);
    return { id: input.slug, passwordSetupLink };
  } catch (error) {
    await auth.deleteUser(uid);
    await ref.delete();
    throw error;
  }
}
