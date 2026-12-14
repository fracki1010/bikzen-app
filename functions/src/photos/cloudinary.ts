import { createHash } from "node:crypto";
import { ApiError } from "../errors.js";

// Port used by the routes. Tests inject a fake; production reads the secret at request time.
export interface PhotoStorage {
  cloudName(): Promise<string>;
  apiKey(): Promise<string>;
  // Signature for a direct browser upload into one folder.
  signUpload(folder: string, timestamp: number): Promise<string>;
  // Removes an asset from Cloudinary. Throws if Cloudinary refuses.
  destroy(publicId: string): Promise<void>;
}

// Cloudinary signs parameters as sha1 of "k=v&k=v" sorted by key, with the API secret appended.
export function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(payload + apiSecret).digest("hex");
}

export interface CloudinaryConfig {
  cloudName: () => Promise<string>;
  apiKey: () => Promise<string>;
  apiSecret: () => Promise<string>;
  fetch?: typeof fetch;
}

export function createCloudinaryStorage(config: CloudinaryConfig): PhotoStorage {
  const doFetch = config.fetch ?? fetch;
  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    async signUpload(folder, timestamp) {
      return signParams({ folder, timestamp }, await config.apiSecret());
    },
    async destroy(publicId) {
      const cloudName = await config.cloudName();
      const apiKey = await config.apiKey();
      const apiSecret = await config.apiSecret();
      const timestamp = Math.floor(Date.now() / 1000);
      const body = new URLSearchParams({
        public_id: publicId,
        timestamp: String(timestamp),
        api_key: apiKey,
        signature: signParams({ public_id: publicId, timestamp }, apiSecret),
      });
      const failure = new ApiError(502, "STORAGE_UNAVAILABLE", "Cloudinary could not delete the photo");
      let res: Response;
      try {
        res = await doFetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, { method: "POST", body });
      } catch {
        throw failure;
      }
      const json = (await res.json().catch(() => null)) as { result?: string } | null;
      // "not found" means it is already gone, which is the state we want.
      if (!res.ok || (json?.result !== "ok" && json?.result !== "not found")) throw failure;
    },
  };
}
