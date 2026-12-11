import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import { getSharedBike } from "../repositories/shareRepository.js";

// Public, read-only. Mounted before authentication: the token in the URL is the only credential.
export function publicShareRoutes(db: Firestore): Router {
  const router = Router();

  router.get("/public/share/:token", async (req, res) => {
    const bike = await getSharedBike(db, String(req.params.token));
    if (!bike) throw new ApiError(404, "NOT_FOUND", "Share link not found");
    res.json(bike);
  });

  return router;
}
