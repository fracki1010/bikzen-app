import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import { createSupply, updateSupply, type SupplyInput, type SupplyPatch, type SupplyUnit } from "../repositories/supplyRepository.js";
import { recalculateServicesForSupply } from "../repositories/recalcRepository.js";
import { invalid, isInt } from "./validation.js";
import { requireAdmin } from "./guards.js";

const UNITS: readonly SupplyUnit[] = ["unit", "cm"];

function parseUnit(value: unknown): SupplyUnit {
  if (typeof value !== "string" || !UNITS.includes(value as SupplyUnit)) invalid("unit must be 'unit' or 'cm'");
  return value as SupplyUnit;
}

function parseName(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) invalid("name is required");
  return (value as string).trim();
}

function parseNonNegativeInt(value: unknown, field: string): number {
  if (!isInt(value) || value < 0) invalid(`${field} must be a non-negative integer`);
  return value;
}

function parseCreate(body: Record<string, unknown>): SupplyInput {
  return {
    name: parseName(body.name),
    unit: parseUnit(body.unit),
    unitCostCents: parseNonNegativeInt(body.unitCostCents, "unitCostCents"),
    stockQuantity: parseNonNegativeInt(body.stockQuantity, "stockQuantity"),
  };
}

function parsePatch(body: Record<string, unknown>): SupplyPatch {
  const patch: SupplyPatch = {};
  if (body.name !== undefined) patch.name = parseName(body.name);
  if (body.unit !== undefined) patch.unit = parseUnit(body.unit);
  if (body.unitCostCents !== undefined) patch.unitCostCents = parseNonNegativeInt(body.unitCostCents, "unitCostCents");
  if (body.stockQuantity !== undefined) patch.stockQuantity = parseNonNegativeInt(body.stockQuantity, "stockQuantity");
  return patch;
}

export function supplyRoutes(db: Firestore): Router {
  const router = Router();

  router.post("/supplies", requireAdmin, async (req, res) => {
    const id = await createSupply(db, res.locals.user.tenantId, parseCreate(req.body ?? {}));
    res.status(201).json({ id });
  });

  router.patch("/supplies/:id", requireAdmin, async (req, res) => {
    const patch = parsePatch(req.body ?? {});
    const tenantId = res.locals.user.tenantId;
    const supplyId = String(req.params.id);
    const found = await updateSupply(db, tenantId, supplyId, patch);
    if (!found) throw new ApiError(404, "NOT_FOUND", "Supply not found");
    if (patch.unitCostCents !== undefined) await recalculateServicesForSupply(db, tenantId, supplyId);
    res.json({ id: req.params.id });
  });

  return router;
}
