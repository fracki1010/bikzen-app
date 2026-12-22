import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { createApp, type AuthUser } from "./app.js";
import { createCloudinaryStorage } from "./photos/cloudinary.js";

// Cloudinary: the cloud name and API key are plain config; the API secret lives in Secret Manager.
const cloudinaryCloudName = defineString("CLOUDINARY_CLOUD_NAME");
const cloudinaryApiKey = defineString("CLOUDINARY_API_KEY");
const cloudinaryApiSecret = defineSecret("CLOUDINARY_API_SECRET");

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
    const name = (decoded.name as string | undefined) ?? decoded.email;
    return { uid: decoded.uid, name, tenantId: shopTenant, role: shopRole, superadmin: isSuperadmin };
  } catch {
    return null;
  }
}

// Read at request time, so the secret is only resolved when a photo is signed or deleted.
const photos = createCloudinaryStorage({
  cloudName: async () => cloudinaryCloudName.value(),
  apiKey: async () => cloudinaryApiKey.value(),
  apiSecret: async () => cloudinaryApiSecret.value(),
});

const app = createApp({ db: getFirestore(), auth: getAuth(), verifyToken, photos });

export const api = onRequest({ secrets: [cloudinaryApiSecret] }, app);
