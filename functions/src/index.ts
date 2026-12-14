import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { createApp, type AuthUser } from "./app.js";

initializeApp();

// Tenant, role and superadmin come only from custom claims set by the backend, never from the request body.
async function verifyToken(token: string): Promise<AuthUser | null> {
  try {
    const decoded = await getAuth().verifyIdToken(token);
    const { tenantId, role, superadmin } = decoded as { tenantId?: unknown; role?: unknown; superadmin?: unknown };
    const shopRole = role === "admin" || role === "staff" ? role : undefined;
    const shopTenant = typeof tenantId === "string" && shopRole ? tenantId : undefined;
    const isSuperadmin = superadmin === true;
    if (!shopTenant && !isSuperadmin) return null;
    return { uid: decoded.uid, tenantId: shopTenant, role: shopRole, superadmin: isSuperadmin };
  } catch {
    return null;
  }
}

const app = createApp({ db: getFirestore(), auth: getAuth(), verifyToken });

export const api = onRequest(app);
