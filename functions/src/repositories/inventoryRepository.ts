import type { Firestore } from "firebase-admin/firestore";
import { isQuantity, roundQuantity } from "@bikzen/shared";
import { ApiError } from "../errors.js";
import { recalculateServicesForSupply } from "./recalcRepository.js";

export interface PurchaseInput {
  quantity: number;
  totalCostCents: number;
}

export type AdjustmentReason = "count" | "breakage" | "expiry" | "other";
const REASONS: readonly AdjustmentReason[] = ["count", "breakage", "expiry", "other"];

// Records a purchase: stock goes up and the unit cost becomes total / quantity, rounded to the cent.
// Services that use the supply are recalculated afterwards, as for any cost change.
export async function recordPurchase(db: Firestore, tenantId: string, supplyId: string, input: PurchaseInput): Promise<string> {
  if (!isQuantity(input.quantity) || input.quantity <= 0) {
    throw new ApiError(400, "VALIDATION", "quantity must be a positive number with at most three decimals");
  }
  if (!Number.isInteger(input.totalCostCents) || input.totalCostCents < 0) {
    throw new ApiError(400, "VALIDATION", "totalCostCents must be a non-negative integer");
  }

  const supplyRef = db.doc(`tenants/${tenantId}/supplies/${supplyId}`);
  const movementRef = db.collection(`tenants/${tenantId}/supplyMovements`).doc();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(supplyRef);
    if (!snap.exists) throw new ApiError(404, "NOT_FOUND", "Supply not found");
    const current = snap.data()?.stockQuantity as number;
    const unitCostCents = Math.round(input.totalCostCents / input.quantity);

    tx.update(supplyRef, { stockQuantity: roundQuantity(current + input.quantity), unitCostCents });
    tx.set(movementRef, {
      supplyId,
      type: "purchase",
      quantity: input.quantity,
      unitCostCents,
      createdAt: new Date().toISOString(),
      tenantId,
    });
  });

  await recalculateServicesForSupply(db, tenantId, supplyId);
  return movementRef.id;
}

// Records an adjustment with a required reason. Rejects when the result would be negative.
export async function recordAdjustment(
  db: Firestore,
  tenantId: string,
  supplyId: string,
  input: { quantity: number; reason: AdjustmentReason },
): Promise<string> {
  if (!isQuantity(input.quantity) || input.quantity === 0) {
    throw new ApiError(400, "VALIDATION", "quantity must be a non-zero number with at most three decimals");
  }
  if (!REASONS.includes(input.reason)) throw new ApiError(400, "VALIDATION", "reason is required");

  const supplyRef = db.doc(`tenants/${tenantId}/supplies/${supplyId}`);
  const movementRef = db.collection(`tenants/${tenantId}/supplyMovements`).doc();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(supplyRef);
    if (!snap.exists) throw new ApiError(404, "NOT_FOUND", "Supply not found");
    const current = snap.data()?.stockQuantity as number;
    if (roundQuantity(current + input.quantity) < 0) {
      throw new ApiError(409, "INSUFFICIENT_STOCK", `Adjustment would leave ${supplyId} below zero`);
    }

    tx.update(supplyRef, { stockQuantity: roundQuantity(current + input.quantity) });
    tx.set(movementRef, {
      supplyId,
      type: "adjustment",
      quantity: input.quantity,
      reason: input.reason,
      createdAt: new Date().toISOString(),
      tenantId,
    });
  });

  return movementRef.id;
}

export async function listMovements(db: Firestore, tenantId: string, supplyId: string) {
  const snap = await db
    .collection(`tenants/${tenantId}/supplyMovements`)
    .where("supplyId", "==", supplyId)
    .orderBy("createdAt", "desc")
    .get();
  return snap.docs.map((doc) => {
    const { tenantId: _tenantId, ...movement } = doc.data();
    return { id: doc.id, ...movement };
  });
}
