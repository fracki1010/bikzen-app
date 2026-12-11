import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import { getJobCosting, listBikeJobs } from "../repositories/bikeRepository.js";
import { createJob } from "../repositories/jobRepository.js";
import { requireAdmin } from "./guards.js";
import { invalid } from "./validation.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseJob(body: Record<string, unknown>) {
  const { serviceIds, date, notes } = body;
  if (!Array.isArray(serviceIds) || !serviceIds.every((id) => typeof id === "string" && id.length > 0)) {
    invalid("serviceIds must be a list of service ids");
  }
  if (typeof date !== "string" || !DATE_PATTERN.test(date)) invalid("date must be YYYY-MM-DD");
  if (notes !== undefined && notes !== null && typeof notes !== "string") invalid("notes must be a string");
  return {
    serviceIds: serviceIds as string[],
    date,
    notes: typeof notes === "string" && notes.trim() !== "" ? notes.trim() : null,
  };
}

export function bikeRoutes(db: Firestore): Router {
  const router = Router();

  router.post("/bikes/:id/jobs", async (req, res) => {
    const id = await createJob(db, res.locals.user.tenantId, {
      bikeId: String(req.params.id),
      ...parseJob(req.body ?? {}),
    });
    res.status(201).json({ id });
  });

  router.get("/bikes/:id/jobs", async (req, res) => {
    res.json(await listBikeJobs(db, res.locals.user.tenantId, String(req.params.id)));
  });

  router.get("/jobs/:id/costing", requireAdmin, async (req, res) => {
    const costing = await getJobCosting(db, res.locals.user.tenantId, String(req.params.id));
    if (!costing) throw new ApiError(404, "NOT_FOUND", "Job costing not found");
    res.json(costing);
  });

  return router;
}
