import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { createApp, type AuthUser } from "./app.js";

initializeApp();

// Tenant and role come only from custom claims set by the backend, never from the request body.
async function verifyToken(token: string): Promise<AuthUser | null> {
  try {
    const decoded = await getAuth().verifyIdToken(token);
    const { tenantId, role } = decoded as { tenantId?: unknown; role?: unknown };
    if (typeof tenantId !== "string" || (role !== "admin" && role !== "staff")) return null;
    return { uid: decoded.uid, tenantId, role };
  } catch {
    return null;
  }
}

const app = createApp({ db: getFirestore(), verifyToken });

export const api = onRequest(app);
