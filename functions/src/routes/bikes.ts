import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { isQuantity } from "@bikzen/shared";
import { ApiError } from "../errors.js";
import {
  getBike,
  getJob,
  getJobCosting,
  getJobPricing,
  listAllBikes,
  listBikeJobs,
  listBikeServices,
  updateBike,
  updateJobDetail,
  type BikePatch,
} from "../repositories/bikeRepository.js";
import { getShare, regenerateShare, setShareEnabled } from "../repositories/shareRepository.js";
import { createJob, updateJobPricing, type CustomLineInput, type UsageLine } from "../repositories/jobRepository.js";
import { requireAdmin } from "./guards.js";
import { invalid, parseDetail, parseText } from "./validation.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseBikePatch(body: Record<string, unknown>): BikePatch {
  if ("customerId" in body) invalid("customerId cannot be changed");
  const patch: BikePatch = {};
  if (body.brand !== undefined) patch.brand = parseText(body.brand, "brand", true) as string;
  if (body.model !== undefined) patch.model = parseText(body.model, "model", true) as string;
  if (body.identifier !== undefined) patch.identifier = parseText(body.identifier, "identifier", false) ?? null;
  return patch;
}

function parseUsage(value: unknown): UsageLine[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) invalid("usage must be a list");
  return value.map((line) => {
    if (typeof line !== "object" || line === null) invalid("usage line must be an object");
    const { serviceId, supplyId, quantity } = line as Record<string, unknown>;
    if (typeof serviceId !== "string" || serviceId.length === 0) invalid("usage serviceId is required");
    if (typeof supplyId !== "string" || supplyId.length === 0) invalid("usage supplyId is required");
    if (!isQuantity(quantity) || quantity <= 0) invalid("usage quantity must be a positive number with at most three decimals");
    return { serviceId, supplyId, quantity };
  });
}

const MAX_CUSTOM_LINES = 20;
const MAX_CUSTOM_NAME = 120;

function parseCustomLines(value: unknown): CustomLineInput[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) invalid("customLines must be a list");
  if (value.length > MAX_CUSTOM_LINES) invalid(`a job has at most ${MAX_CUSTOM_LINES} quick lines`);
  return value.map((raw, index) => {
    const line = (raw ?? {}) as Record<string, unknown>;
    const name = parseText(line.name, `customLines[${index}].name`, true) as string;
    if (name.length > MAX_CUSTOM_NAME) invalid(`customLines[${index}].name must be at most ${MAX_CUSTOM_NAME} characters`);
    const salePriceCents = line.salePriceCents;
    if (typeof salePriceCents !== "number" || !Number.isInteger(salePriceCents) || salePriceCents < 0) {
      invalid(`customLines[${index}].salePriceCents must be a whole number of cents, zero or more`);
    }
    const costCents = line.costCents ?? 0;
    if (typeof costCents !== "number" || !Number.isInteger(costCents) || costCents < 0) {
      invalid(`customLines[${index}].costCents must be a whole number of cents, zero or more`);
    }
    return { name, salePriceCents: salePriceCents as number, costCents: costCents as number };
  });
}

// Discount (negative) or surcharge (positive) on the whole job, in cents.
function parseAdjustment(value: unknown, reason: unknown): { adjustmentCents: number; adjustmentReason: string | null } {
  if (value === undefined || value === null) return { adjustmentCents: 0, adjustmentReason: null };
  if (typeof value !== "number" || !Number.isInteger(value)) invalid("adjustmentCents must be a whole number of cents");
  const text = reason === undefined || reason === null ? "" : parseText(reason, "adjustmentReason", false) ?? "";
  if (text.length > 120) invalid("adjustmentReason must be at most 120 characters");
  return { adjustmentCents: value as number, adjustmentReason: text === "" ? null : text };
}

function parseJob(body: Record<string, unknown>) {
  const { serviceIds, date, notes, detail, usage, customLines, adjustmentCents, adjustmentReason } = body;
  if (!Array.isArray(serviceIds) || !serviceIds.every((id) => typeof id === "string" && id.length > 0)) {
    invalid("serviceIds must be a list of service ids");
  }
  if (typeof date !== "string" || !DATE_PATTERN.test(date)) invalid("date must be YYYY-MM-DD");
  if (notes !== undefined && notes !== null && typeof notes !== "string") invalid("notes must be a string");
  return {
    serviceIds: serviceIds as string[],
    date,
    notes: typeof notes === "string" && notes.trim() !== "" ? notes.trim() : null,
    detail: parseDetail(detail, "detail") ?? null,
    usage: parseUsage(usage),
    customLines: parseCustomLines(customLines),
    ...parseAdjustment(adjustmentCents, adjustmentReason),
  };
}

export function bikeRoutes(db: Firestore): Router {
  const router = Router();

  router.get("/bikes", async (_req, res) => {
    res.json(await listAllBikes(db, res.locals.user.tenantId));
  });

  router.get("/bikes/:id", async (req, res) => {
    const bike = await getBike(db, res.locals.user.tenantId, String(req.params.id));
    if (!bike) throw new ApiError(404, "NOT_FOUND", "Bike not found");
    res.json(bike);
  });

  router.patch("/bikes/:id", async (req, res) => {
    const found = await updateBike(
      db,
      res.locals.user.tenantId,
      String(req.params.id),
      parseBikePatch(req.body ?? {}),
    );
    if (!found) throw new ApiError(404, "NOT_FOUND", "Bike not found");
    res.json({ id: req.params.id });
  });

  // Staff and admin both manage the owner link: it shows no costs and no internal notes.
  router.get("/bikes/:id/share", async (req, res) => {
    const share = await getShare(db, res.locals.user.tenantId, String(req.params.id));
    if (!share) throw new ApiError(404, "NOT_FOUND", "Bike not found");
    res.json(share);
  });

  router.post("/bikes/:id/share/regenerate", async (req, res) => {
    const token = await regenerateShare(db, res.locals.user.tenantId, String(req.params.id));
    if (!token) throw new ApiError(404, "NOT_FOUND", "Bike not found");
    res.json({ enabled: true, token });
  });

  router.patch("/bikes/:id/share", async (req, res) => {
    const enabled = req.body?.enabled;
    if (typeof enabled !== "boolean") invalid("enabled must be a boolean");
    const found = await setShareEnabled(db, res.locals.user.tenantId, String(req.params.id), enabled);
    if (!found) throw new ApiError(404, "NOT_FOUND", "Bike not found");
    res.json({ enabled });
  });

  router.get("/jobs/:id", async (req, res) => {
    const job = await getJob(db, res.locals.user.tenantId, String(req.params.id));
    if (!job) throw new ApiError(404, "NOT_FOUND", "Job not found");
    res.json(job);
  });

  // Only the detail the owner sees can be edited after the job is registered.
  router.patch("/jobs/:id", async (req, res) => {
    const detail = parseDetail(req.body?.detail, "detail");
    if (detail === undefined) invalid("detail is required");
    const found = await updateJobDetail(db, res.locals.user.tenantId, String(req.params.id), detail);
    if (!found) throw new ApiError(404, "NOT_FOUND", "Job not found");
    res.json({ id: req.params.id });
  });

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

  router.get("/bikes/:id/services", async (req, res) => {
    res.json(await listBikeServices(db, res.locals.user.tenantId, String(req.params.id)));
  });

  router.get("/jobs/:id/pricing", requireAdmin, async (req, res) => {
    const pricing = await getJobPricing(db, res.locals.user.tenantId, String(req.params.id));
    if (!pricing) throw new ApiError(404, "NOT_FOUND", "Job not found");
    res.json(pricing);
  });

  // Money on a registered job: quick lines and the total adjustment. Admin only, like costs.
  router.patch("/jobs/:id/pricing", requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    const { adjustmentCents, adjustmentReason } = parseAdjustment(body.adjustmentCents, body.adjustmentReason);
    const found = await updateJobPricing(db, res.locals.user.tenantId, String(req.params.id), {
      customLines: parseCustomLines(body.customLines),
      adjustmentCents,
      adjustmentReason,
    });
    if (!found) throw new ApiError(404, "NOT_FOUND", "Job not found");
    res.status(204).end();
  });

  router.get("/jobs/:id/costing", requireAdmin, async (req, res) => {
    const costing = await getJobCosting(db, res.locals.user.tenantId, String(req.params.id));
    if (!costing) throw new ApiError(404, "NOT_FOUND", "Job costing not found");
    res.json(costing);
  });

  return router;
}
