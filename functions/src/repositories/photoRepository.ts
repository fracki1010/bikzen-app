import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import type { PhotoStorage } from "../photos/cloudinary.js";

export const PHOTO_FORMATS = ["jpg", "png", "webp"] as const;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export interface PhotoInput {
  publicId: string;
  url: string;
  format: (typeof PHOTO_FORMATS)[number];
  bytes: number;
  bikeId: string | null;
  jobId: string | null;
}

// Every photo lives in its company folder, so a company can only register and delete its own files.
export function folderFor(tenantId: string): string {
  return `bikzen/${tenantId}`;
}

export async function registerPhoto(db: Firestore, tenantId: string, input: PhotoInput): Promise<string> {
  if (!input.publicId.startsWith(`${folderFor(tenantId)}/`)) {
    throw new ApiError(400, "VALIDATION", "publicId must be inside this company's folder");
  }
  if (input.bikeId && !(await db.doc(`tenants/${tenantId}/bikes/${input.bikeId}`).get()).exists) {
    throw new ApiError(404, "NOT_FOUND", "Bike not found");
  }
  if (input.jobId && !(await db.doc(`tenants/${tenantId}/jobs/${input.jobId}`).get()).exists) {
    throw new ApiError(404, "NOT_FOUND", "Job not found");
  }
  const ref = db.collection(`tenants/${tenantId}/photos`).doc();
  await ref.set({ ...input, createdAt: new Date().toISOString(), tenantId });
  return ref.id;
}

export async function listPhotos(db: Firestore, tenantId: string, filter: { bikeId?: string; jobId?: string }) {
  const field = filter.bikeId ? "bikeId" : "jobId";
  const value = filter.bikeId ?? filter.jobId;
  const snap = await db.collection(`tenants/${tenantId}/photos`).where(field, "==", value).get();
  return snap.docs
    .map((doc) => {
      const { tenantId: _tenantId, ...photo } = doc.data() as { tenantId?: string; createdAt: string } & Record<string, unknown>;
      return { id: doc.id, ...photo };
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

// Removes the file from Cloudinary first. If that fails, the record stays so the user can retry.
export async function deletePhoto(db: Firestore, storage: PhotoStorage, tenantId: string, photoId: string): Promise<void> {
  const ref = db.doc(`tenants/${tenantId}/photos/${photoId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "NOT_FOUND", "Photo not found");
  const publicId = snap.data()?.publicId as string;
  if (!publicId.startsWith(`${folderFor(tenantId)}/`)) throw new ApiError(404, "NOT_FOUND", "Photo not found");
  await storage.destroy(publicId);
  await ref.delete();
}
