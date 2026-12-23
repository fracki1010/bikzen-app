import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { isQuantity, roundQuantity } from "@bikzen/shared";
import { ApiError } from "../errors.js";
import {
  createSupply,
  getSupply,
  listSupplies,
  updateSupply,
  type SupplyInput,
  type SupplyPatch,
  type SupplyUnit,
} from "../repositories/supplyRepository.js";
import { recalculateServicesForSupply } from "../repositories/recalcRepository.js";
import {
  listMovements,
  listSupplyUsage,
  recordAdjustment,
  recordPurchase,
  type AdjustmentReason,
} from "../repositories/inventoryRepository.js";
import { invalid, isInt, parseText } from "./validation.js";
import { actorOf, requireAdmin } from "./guards.js";

const UNITS: readonly SupplyUnit[] = ["unit", "cm", "l", "kg"];

function parseUnit(value: unknown): SupplyUnit {
  if (typeof value !== "string" || !UNITS.includes(value as SupplyUnit)) invalid(`unit must be one of: ${UNITS.join(", ")}`);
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

function parseNonNegativeQuantity(value: unknown, field: string): number {
  if (!isQuantity(value) || value < 0) invalid(`${field} must be a non-negative number with at most three decimals`);
  return roundQuantity(value);
}

// Null clears the sale price (the supply leaves the counter); a number sets it.
function parseSalePrice(value: unknown): number | null {
  if (value === null) return null;
  return parseNonNegativeInt(value, "salePriceCents");
}

// Null clears the minimum: the supply stops counting as low stock.
function parseMinStock(value: unknown): number | null {
  return value === null ? null : parseNonNegativeQuantity(value, "minStockQuantity");
}

// Stock holds three decimals, so one unit cannot be split in more than 1000 bikes.
function parseBikesPerUnit(value: unknown): number | null {
  if (value === null) return null;
  if (!isInt(value) || value < 1 || value > 1000) invalid("bikesPerUnit must be null or an integer between 1 and 1000");
  return value;
}

function parseCreate(body: Record<string, unknown>): SupplyInput {
  return {
    name: parseName(body.name),
    unit: parseUnit(body.unit),
    unitCostCents: parseNonNegativeInt(body.unitCostCents, "unitCostCents"),
    stockQuantity: parseNonNegativeQuantity(body.stockQuantity, "stockQuantity"),
    salePriceCents: body.salePriceCents === undefined ? null : parseSalePrice(body.salePriceCents),
    minStockQuantity: body.minStockQuantity === undefined ? null : parseMinStock(body.minStockQuantity),
    bikesPerUnit: body.bikesPerUnit === undefined ? null : parseBikesPerUnit(body.bikesPerUnit),
  };
}

function parsePatch(body: Record<string, unknown>): SupplyPatch {
  const patch: SupplyPatch = {};
  if (body.name !== undefined) patch.name = parseName(body.name);
  if (body.unit !== undefined) patch.unit = parseUnit(body.unit);
  if (body.unitCostCents !== undefined) patch.unitCostCents = parseNonNegativeInt(body.unitCostCents, "unitCostCents");
  if (body.salePriceCents !== undefined) patch.salePriceCents = parseSalePrice(body.salePriceCents);
  if (body.minStockQuantity !== undefined) patch.minStockQuantity = parseMinStock(body.minStockQuantity);
  if (body.bikesPerUnit !== undefined) patch.bikesPerUnit = parseBikesPerUnit(body.bikesPerUnit);
  // Stock only changes through purchases, adjustments and job consumption.
  if (body.stockQuantity !== undefined) invalid("stockQuantity cannot be changed directly; use purchases or adjustments");
  return patch;
}

export function supplyRoutes(db: Firestore): Router {
  const router = Router();

  router.get("/supplies", requireAdmin, async (_req, res) => {
    res.json(await listSupplies(db, res.locals.user.tenantId));
  });

  router.get("/supplies/:id", requireAdmin, async (req, res) => {
    const supply = await getSupply(db, res.locals.user.tenantId, String(req.params.id));
    if (!supply) throw new ApiError(404, "NOT_FOUND", "Supply not found");
    res.json(supply);
  });

  router.post("/supplies/:id/purchases", requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    if (body.paidFromCash !== undefined && typeof body.paidFromCash !== "boolean") invalid("paidFromCash must be true or false");
    const supplier = parseText(body.supplier, "supplier", false);
    if (supplier !== undefined && supplier.length > 120) invalid("supplier must be at most 120 characters");
    const id = await recordPurchase(db, res.locals.user.tenantId, String(req.params.id), {
      quantity: body.quantity as number,
      totalCostCents: body.totalCostCents as number,
      supplier: supplier ? supplier : null,
      paidFromCash: body.paidFromCash === true,
    }, actorOf(res));
    res.status(201).json({ id });
  });

  router.post("/supplies/:id/adjustments", requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    const id = await recordAdjustment(db, res.locals.user.tenantId, String(req.params.id), {
      quantity: body.quantity as number,
      reason: body.reason as AdjustmentReason,
    });
    res.status(201).json({ id });
  });

  router.get("/supplies/:id/movements", requireAdmin, async (req, res) => {
    res.json(await listMovements(db, res.locals.user.tenantId, String(req.params.id)));
  });

  router.get("/supplies/:id/usage", requireAdmin, async (req, res) => {
    res.json(await listSupplyUsage(db, res.locals.user.tenantId, String(req.params.id)));
  });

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
