import type { Firestore } from "firebase-admin/firestore";
import { isQuantity, roundQuantity } from "@bikzen/shared";
import type { Actor } from "./cashTimeline.js";
import { ApiError } from "../errors.js";
import { recalculateServicesForSupply } from "./recalcRepository.js";
import { findOpenCashSessionId } from "./cashRepository.js";

export interface PurchaseInput {
  quantity: number;
  totalCostCents: number;
  supplier?: string | null;
  paidFromCash?: boolean;
}

export type AdjustmentReason = "count" | "breakage" | "expiry" | "other";
const REASONS: readonly AdjustmentReason[] = ["count", "breakage", "expiry", "other"];

// Records a purchase: stock goes up and the unit cost becomes total / quantity, rounded to the cent.
// Paid from the drawer, it also records an expense: in the open cash session, or pending when none is open.
// Services that use the supply are recalculated afterwards, as for any cost change.
export async function recordPurchase(
  db: Firestore,
  tenantId: string,
  supplyId: string,
  input: PurchaseInput,
  createdBy: Actor,
): Promise<string> {
  if (!isQuantity(input.quantity) || input.quantity <= 0) {
    throw new ApiError(400, "VALIDATION", "quantity must be a positive number with at most three decimals");
  }
  if (!Number.isInteger(input.totalCostCents) || input.totalCostCents < 0) {
    throw new ApiError(400, "VALIDATION", "totalCostCents must be a non-negative integer");
  }

  const supplyRef = db.doc(`tenants/${tenantId}/supplies/${supplyId}`);
  const movementRef = db.collection(`tenants/${tenantId}/supplyMovements`).doc();
  const expenseRef = db.collection(`tenants/${tenantId}/cashMovements`).doc();
  const paidFromCash = input.paidFromCash === true;

  await db.runTransaction(async (tx) => {
    // Reads first: the open session and the supply. Writes follow.
    const cashSessionId = paidFromCash ? await findOpenCashSessionId(tx, db, tenantId) : null;
    const snap = await tx.get(supplyRef);
    if (!snap.exists) throw new ApiError(404, "NOT_FOUND", "Supply not found");
    const current = snap.data()?.stockQuantity as number;
    const unitCostCents = Math.round(input.totalCostCents / input.quantity);
    const createdAt = new Date().toISOString();

    tx.update(supplyRef, { stockQuantity: roundQuantity(current + input.quantity), unitCostCents });
    tx.set(movementRef, {
      supplyId,
      type: "purchase",
      quantity: input.quantity,
      unitCostCents,
      supplier: input.supplier ?? null,
      paidFromCash,
      createdAt,
      tenantId,
    });
    if (paidFromCash) {
      tx.set(expenseRef, {
        type: "expense",
        amountCents: input.totalCostCents,
        cashSessionId,
        status: cashSessionId ? "assigned" : "pending",
        supplyMovementId: movementRef.id,
        createdAt,
        createdBy,
        tenantId,
      });
    }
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

// Consumption of one supply by job and service: which bike it went into and how much each service used.
// Consumption recorded before services were tracked has serviceId null.
export async function listSupplyUsage(db: Firestore, tenantId: string, supplyId: string) {
  const movements = (await listMovements(db, tenantId, supplyId)) as {
    id: string;
    type: string;
    quantity: number;
    jobId?: string;
    serviceId?: string;
  }[];
  const consumptions = movements.filter((m) => m.type === "consumption" && m.jobId);

  const rows = await Promise.all(
    consumptions.map(async (m) => {
      const job = (await db.doc(`tenants/${tenantId}/jobs/${m.jobId}`).get()).data() ?? {};
      const bike = (await db.doc(`tenants/${tenantId}/bikes/${job.bikeId}`).get()).data() ?? {};
      const line = (job.lines as { serviceId: string; name: string }[] | undefined)?.find(
        (l) => l.serviceId === m.serviceId,
      );
      return {
        movementId: m.id,
        jobId: m.jobId!,
        date: (job.date as string | undefined) ?? null,
        bikeId: (job.bikeId as string | undefined) ?? null,
        brand: (bike.brand as string | undefined) ?? null,
        model: (bike.model as string | undefined) ?? null,
        identifier: (bike.identifier as string | undefined) ?? null,
        serviceId: m.serviceId ?? null,
        serviceName: line?.name ?? null,
        quantity: roundQuantity(-m.quantity),
      };
    }),
  );

  return {
    rows,
    bikeCount: new Set(rows.map((row) => row.bikeId)).size,
    totalQuantity: roundQuantity(rows.reduce((sum, row) => sum + row.quantity, 0)),
  };
}
