import type { PhotoStorage } from "../../src/photos/cloudinary.js";
import { ApiError } from "../../src/errors.js";

// In-memory Cloudinary stand-in. `destroyed` records what the routes asked Cloudinary to delete.
export function fakePhotoStorage(options: { failDestroy?: boolean } = {}) {
  const destroyed: string[] = [];
  const storage: PhotoStorage & { destroyed: string[] } = {
    destroyed,
    async cloudName() {
      return "demo-cloud";
    },
    async apiKey() {
      return "demo-key";
    },
    async signUpload(folder, timestamp) {
      return `sig:${folder}:${timestamp}`;
    },
    async destroy(publicId) {
      if (options.failDestroy) throw new ApiError(502, "STORAGE_UNAVAILABLE", "Cloudinary could not delete the photo");
      destroyed.push(publicId);
    },
  };
  return storage;
}
