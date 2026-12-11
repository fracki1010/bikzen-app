import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { isQuantity, roundQuantity } from "@bikzen/shared";
import { ApiError } from "../errors.js";
import {
  createService,
  getService,
  getServiceCosting,
  getServiceCostFields,
  listActiveServices,
  updateService,
  type RecipeLine,
  type ServicePatch,
} from "../repositories/serviceRepository.js";
import { requireAdmin } from "./guards.js";
import { invalid, isInt, parseDetail } from "./validation.js";

const DEFAULT_MARGIN_PERCENT = 10;

function parseRecipe(value: unknown): RecipeLine[] {
  if (!Array.isArray(value)) invalid("recipe must be an array");
  return value.map((line) => {
    if (typeof line !== "object" || line === null) invalid("recipe line must be an object");
    const { supplyId, quantity } = line as Record<string, unknown>;
    if (typeof supplyId !== "string" || supplyId.length === 0) invalid("supplyId is required");
    if (!isQuantity(quantity) || quantity <= 0) invalid("quantity must be a positive number with at most three decimals");
    return { supplyId, quantity: roundQuantity(quantity) };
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
  const { name, description, laborCents, marginPercent, priceOverrideCents, recipe } = body;
  if (typeof name !== "string" || name.trim().length === 0) invalid("name is required");
  if (!isInt(laborCents) || laborCents < 0) invalid("laborCents must be a non-negative integer");
  return {
    name: name.trim(),
    description: parseDetail(description, "description") ?? null,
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
  if (body.description !== undefined) patch.description = parseDetail(body.description, "description") ?? null;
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

  // Staff sees name and sale price. Admin also gets cost, profit and margin; the recipe never leaves for staff.
  router.get("/services/:id", async (req, res) => {
    const tenantId = res.locals.user.tenantId;
    const id = String(req.params.id);
    const service = await getService(db, tenantId, id);
    if (!service) throw new ApiError(404, "NOT_FOUND", "Service not found");
    if (res.locals.user.role !== "admin") return res.json(service);
    const costing = await getServiceCostFields(db, tenantId, id);
    res.json({
      ...service,
      costCents: costing?.costCents ?? null,
      profitCents: costing?.profitCents ?? null,
      marginPercent: costing?.marginPercent ?? null,
      laborCents: costing?.laborCents ?? null,
      priceOverrideCents: costing?.priceOverrideCents ?? null,
      recipe: costing?.recipe ?? [],
    });
  });

  router.get("/services/:id/costing", requireAdmin, async (req, res) => {
    const costing = await getServiceCosting(db, res.locals.user.tenantId, String(req.params.id));
    if (!costing) throw new ApiError(404, "NOT_FOUND", "Service costing not found");
    res.json(costing);
  });

  return router;
}
