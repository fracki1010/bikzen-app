import { apiFetch, ApiRequestError } from "../../lib/api";
import { compressForUpload } from "../../lib/photoResize";

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Who the photo belongs to. A photo can belong to a bike, to a job, or to both.
export interface PhotoOwner {
  bikeId?: string | null;
  jobId?: string | null;
}

// Returns the reason a file cannot be uploaded, or null when it can.
export function photoProblem(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return "La foto debe ser JPG, PNG o WebP.";
  if (file.size > MAX_PHOTO_BYTES) return "La foto supera los 10 MB.";
  return null;
}

async function failure(response: Response, fallback: string): Promise<never> {
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? fallback);
}

// The browser compresses the photo, uploads it straight to Cloudinary with a signature from the
// backend, then registers it so it shows up in the galleries.
export async function uploadPhoto(file: File, owner: PhotoOwner): Promise<void> {
  const blob = await compressForUpload(file);
  const signResponse = await apiFetch("/api/photos/signature", { method: "POST" });
  if (!signResponse.ok) await failure(signResponse, "No se pudo preparar la subida.");
  const sign = (await signResponse.json()) as {
    cloudName: string;
    apiKey: string;
    folder: string;
    timestamp: number;
    signature: string;
  };

  const form = new FormData();
  form.append("file", blob);
  form.append("api_key", sign.apiKey);
  form.append("timestamp", String(sign.timestamp));
  form.append("folder", sign.folder);
  form.append("signature", sign.signature);
  const cloudinary = await fetch(`https://api.cloudinary.com/v1_1/${sign.cloudName}/image/upload`, { method: "POST", body: form });
  if (!cloudinary.ok) throw new ApiRequestError(cloudinary.status, "UNKNOWN", "No se pudo subir la foto.");
  const asset = (await cloudinary.json()) as { public_id: string; secure_url: string; format: string; bytes: number };

  const registered = await apiFetch("/api/photos", {
    method: "POST",
    body: JSON.stringify({
      publicId: asset.public_id,
      url: asset.secure_url,
      format: asset.format === "jpeg" ? "jpg" : asset.format,
      bytes: asset.bytes,
      bikeId: owner.bikeId ?? null,
      jobId: owner.jobId ?? null,
    }),
  });
  if (!registered.ok) await failure(registered, "No se pudo guardar la foto.");
}
