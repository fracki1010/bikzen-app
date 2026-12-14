import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import {
  PHOTO_FORMATS,
  MAX_PHOTO_BYTES,
  deletePhoto,
  folderFor,
  listPhotos,
  registerPhoto,
  type PhotoInput,
} from "../repositories/photoRepository.js";
import type { PhotoStorage } from "../photos/cloudinary.js";
import { invalid, parseText } from "./validation.js";

function parseOptionalId(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  return parseText(value, field, true) as string;
}

function parsePhoto(body: Record<string, unknown>): PhotoInput {
  const publicId = parseText(body.publicId, "publicId", true) as string;
  const url = parseText(body.url, "url", true) as string;
  if (!url.startsWith("https://res.cloudinary.com/")) invalid("url must be a Cloudinary https URL");
  if (!PHOTO_FORMATS.includes(body.format as (typeof PHOTO_FORMATS)[number])) {
    invalid(`format must be one of: ${PHOTO_FORMATS.join(", ")}`);
  }
  if (typeof body.bytes !== "number" || !Number.isInteger(body.bytes) || body.bytes <= 0 || body.bytes > MAX_PHOTO_BYTES) {
    invalid("bytes must be a whole number between 1 and 10 MB");
  }
  const bikeId = parseOptionalId(body.bikeId, "bikeId");
  const jobId = parseOptionalId(body.jobId, "jobId");
  if (!bikeId && !jobId) invalid("a photo belongs to a bike, a job, or both");
  return { publicId, url, format: body.format as PhotoInput["format"], bytes: body.bytes, bikeId, jobId };
}

// Both roles upload and see photos: the browser uploads directly to Cloudinary with a signature from here.
export function photoRoutes(db: Firestore, storage: PhotoStorage): Router {
  const router = Router();

  router.post("/photos/signature", async (_req, res) => {
    const folder = folderFor(res.locals.user.tenantId);
    const timestamp = Math.floor(Date.now() / 1000);
    res.json({
      cloudName: await storage.cloudName(),
      apiKey: await storage.apiKey(),
      folder,
      timestamp,
      signature: await storage.signUpload(folder, timestamp),
    });
  });

  router.post("/photos", async (req, res) => {
    const id = await registerPhoto(db, res.locals.user.tenantId, parsePhoto(req.body ?? {}));
    res.status(201).json({ id });
  });

  router.get("/photos", async (req, res) => {
    const bikeId = typeof req.query.bikeId === "string" ? req.query.bikeId : undefined;
    const jobId = typeof req.query.jobId === "string" ? req.query.jobId : undefined;
    if (!bikeId === !jobId) invalid("pass exactly one of bikeId or jobId");
    res.json(await listPhotos(db, res.locals.user.tenantId, { bikeId, jobId }));
  });

  router.delete("/photos/:id", async (req, res) => {
    await deletePhoto(db, storage, res.locals.user.tenantId, String(req.params.id));
    res.status(204).end();
  });

  return router;
}
