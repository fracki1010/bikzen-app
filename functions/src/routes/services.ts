import { Router, type NextFunction, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import {
  createService,
  getServiceCosting,
  listActiveServices,
  updateService,
  type RecipeLine,
  type ServicePatch,
} from "../repositories/serviceRepository.js";

const DEFAULT_MARGIN_PERCENT = 10;

function invalid(message: string): never {
  throw new ApiError(400, "VALIDATION", message);
}

function isInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function parseRecipe(value: unknown): RecipeLine[] {
  if (!Array.isArray(value)) invalid("recipe must be an array");
  return value.map((line) => {
    if (typeof line !== "object" || line === null) invalid("recipe line must be an object");
    const { supplyId, quantity } = line as Record<string, unknown>;
    if (typeof supplyId !== "string" || supplyId.length === 0) invalid("supplyId is required");
    if (!isInt(quantity) || quantity <= 0) invalid("quantity must be a positive integer");
    return { supplyId, quantity };
  });
}

function parseMargin(value: unknown): number {
  if (!isInt(value) || value < 0 || value > 1000) invalid("marginPercent must be an integer between 0 and 1000");
  return value;
}

function parseOverride(value: unknown): number | null {
  if (value === null) return null;
  if (!isInt(value) || value < 0) invalid("priceOverrideCents must be null or a non-negative integer");
  return value;
}

function parseCreate(body: Record<string, unknown>) {
  const { name, laborCents, marginPercent, priceOverrideCents, recipe } = body;
  if (typeof name !== "string" || name.trim().length === 0) invalid("name is required");
  if (!isInt(laborCents) || laborCents < 0) invalid("laborCents must be a non-negative integer");
  return {
    name: name.trim(),
    laborCents,
    marginPercent: marginPercent === undefined ? DEFAULT_MARGIN_PERCENT : parseMargin(marginPercent),
    priceOverrideCents: priceOverrideCents === undefined ? null : parseOverride(priceOverrideCents),
    recipe: recipe === undefined ? [] : parseRecipe(recipe),
  };
}

function parsePatch(body: Record<string, unknown>): ServicePatch {
  const patch: ServicePatch = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length === 0) invalid("name must not be empty");
    patch.name = (body.name as string).trim();
  }
  if (body.active !== undefined) {
    if (typeof body.active !== "boolean") invalid("active must be a boolean");
    patch.active = body.active;
  }
  if (body.laborCents !== undefined) {
    if (!isInt(body.laborCents) || body.laborCents < 0) invalid("laborCents must be a non-negative integer");
    patch.laborCents = body.laborCents;
  }
  if (body.marginPercent !== undefined) patch.marginPercent = parseMargin(body.marginPercent);
  if (body.priceOverrideCents !== undefined) patch.priceOverrideCents = parseOverride(body.priceOverrideCents);
  if (body.recipe !== undefined) patch.recipe = parseRecipe(body.recipe);
  return patch;
}

function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.user?.role !== "admin") {
    next(new ApiError(403, "FORBIDDEN", "Admin role required"));
    return;
  }
  next();
}

export function serviceRoutes(db: Firestore): Router {
  const router = Router();

  router.get("/services", async (_req, res) => {
    res.json(await listActiveServices(db, res.locals.user.tenantId));
  });

  router.post("/services", requireAdmin, async (req, res) => {
    const input = parseCreate(req.body ?? {});
    const id = await createService(db, res.locals.user.tenantId, input);
    res.status(201).json({ id });
  });

  router.patch("/services/:id", requireAdmin, async (req, res) => {
    const patch = parsePatch(req.body ?? {});
    const found = await updateService(db, res.locals.user.tenantId, String(req.params.id), patch);
    if (!found) throw new ApiError(404, "NOT_FOUND", "Service not found");
    res.json({ id: req.params.id });
  });

  router.get("/services/:id/costing", requireAdmin, async (req, res) => {
    const costing = await getServiceCosting(db, res.locals.user.tenantId, String(req.params.id));
    if (!costing) throw new ApiError(404, "NOT_FOUND", "Service costing not found");
    res.json(costing);
  });

  return router;
}
