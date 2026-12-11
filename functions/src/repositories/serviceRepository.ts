import type { Firestore, Transaction } from "firebase-admin/firestore";
import { costCents, profitCents, salePriceCents, type SupplyLine } from "@bikzen/shared";
import { ApiError } from "../errors.js";

export interface RecipeLine {
  supplyId: string;
  quantity: number;
}

export interface ServiceInput {
  name: string;
  description?: string | null;
  laborCents: number;
  marginPercent: number;
  priceOverrideCents: number | null;
  recipe: RecipeLine[];
}

export interface ServicePatch {
  name?: string;
  description?: string | null;
  active?: boolean;
  laborCents?: number;
  marginPercent?: number;
  priceOverrideCents?: number | null;
  recipe?: RecipeLine[];
}

interface CostingFields {
  laborCents: number;
  marginPercent: number;
  priceOverrideCents: number | null;
  recipe: RecipeLine[];
}

// Reads each supply inside the transaction. Must run before any write.
async function readSupplyLines(
  db: Firestore,
  tx: Transaction,
  tenantId: string,
  recipe: RecipeLine[],
): Promise<SupplyLine[]> {
  return Promise.all(
    recipe.map(async (line) => {
      const snap = await tx.get(db.doc(`tenants/${tenantId}/supplies/${line.supplyId}`));
      if (!snap.exists) throw new ApiError(400, "VALIDATION", `Supply not found: ${line.supplyId}`);
      return { unitCostCents: snap.data()?.unitCostCents as number, quantity: line.quantity };
    }),
  );
}

function buildSnapshot(fields: CostingFields, lines: SupplyLine[]) {
  const cost = costCents(fields.laborCents, lines);
  const sale = salePriceCents(cost, fields.marginPercent, fields.priceOverrideCents);
  return {
    salePriceCents: sale,
    costing: {
      ...fields,
      supplyIds: [...new Set(fields.recipe.map((line) => line.supplyId))],
      costCents: cost,
      profitCents: profitCents(sale, cost),
    },
  };
}

// Writes services and serviceCosting in one transaction. The cost snapshot is
// computed from the supplies read inside the same transaction.
export async function createService(db: Firestore, tenantId: string, input: ServiceInput): Promise<string> {
  const serviceRef = db.collection(`tenants/${tenantId}/services`).doc();
  const costingRef = db.collection(`tenants/${tenantId}/serviceCosting`).doc(serviceRef.id);

  return db.runTransaction(async (tx) => {
    const lines = await readSupplyLines(db, tx, tenantId, input.recipe);
    const snap = buildSnapshot(input, lines);

    tx.set(serviceRef, {
      name: input.name,
      description: input.description ?? null,
      active: true,
      salePriceCents: snap.salePriceCents,
      tenantId,
    });
    tx.set(costingRef, { ...snap.costing, tenantId });
    return serviceRef.id;
  });
}

// Recomputes one service inside an open transaction. Returns false when it does not exist.
// All reads happen before writes, as Firestore transactions require.
export async function recomputeServiceInTransaction(
  db: Firestore,
  tx: Transaction,
  tenantId: string,
  serviceId: string,
  patch: ServicePatch,
): Promise<boolean> {
  const serviceRef = db.doc(`tenants/${tenantId}/services/${serviceId}`);
  const costingRef = db.doc(`tenants/${tenantId}/serviceCosting/${serviceId}`);

  const [serviceSnap, costingSnap] = await Promise.all([tx.get(serviceRef), tx.get(costingRef)]);
  if (!serviceSnap.exists || !costingSnap.exists) return false;

  const current = costingSnap.data() as CostingFields;
  const merged: CostingFields = {
    laborCents: patch.laborCents ?? current.laborCents,
    marginPercent: patch.marginPercent ?? current.marginPercent,
    priceOverrideCents: patch.priceOverrideCents !== undefined ? patch.priceOverrideCents : current.priceOverrideCents,
    recipe: patch.recipe ?? current.recipe,
  };

  const lines = await readSupplyLines(db, tx, tenantId, merged.recipe);
  const snap = buildSnapshot(merged, lines);

  tx.update(serviceRef, {
    name: patch.name ?? serviceSnap.data()?.name,
    description: patch.description !== undefined ? patch.description : (serviceSnap.data()?.description ?? null),
    active: patch.active ?? serviceSnap.data()?.active,
    salePriceCents: snap.salePriceCents,
  });
  tx.set(costingRef, { ...snap.costing, tenantId });
  return true;
}

export async function updateService(
  db: Firestore,
  tenantId: string,
  serviceId: string,
  patch: ServicePatch,
): Promise<boolean> {
  return db.runTransaction((tx) => recomputeServiceInTransaction(db, tx, tenantId, serviceId, patch));
}

// Public catalog view for staff: only active services and only the price fields.
export async function listActiveServices(db: Firestore, tenantId: string) {
  const snap = await db.collection(`tenants/${tenantId}/services`).where("active", "==", true).get();
  return snap.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      name: data.name as string,
      description: (data.description as string | null | undefined) ?? null,
      active: true,
      salePriceCents: data.salePriceCents as number,
    };
  });
}

// Staff view of one service. Returns null when it does not exist in this tenant.
export async function getService(db: Firestore, tenantId: string, serviceId: string) {
  const snap = await db.doc(`tenants/${tenantId}/services/${serviceId}`).get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  return {
    id: snap.id,
    name: data.name as string,
    description: (data.description as string | null | undefined) ?? null,
    salePriceCents: data.salePriceCents as number,
    active: data.active as boolean,
  };
}

// Cost fields for the admin view of a service. Returns null when there is no costing record.
// Also returns the editable inputs (labor, override, recipe) so the admin edit screen can load them.
export async function getServiceCostFields(
  db: Firestore,
  tenantId: string,
  serviceId: string,
): Promise<
  | {
      costCents: number;
      profitCents: number;
      marginPercent: number;
      laborCents: number;
      priceOverrideCents: number | null;
      recipe: RecipeLine[];
    }
  | null
> {
  const snap = await db.doc(`tenants/${tenantId}/serviceCosting/${serviceId}`).get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  return {
    costCents: data.costCents as number,
    profitCents: data.profitCents as number,
    marginPercent: data.marginPercent as number,
    laborCents: data.laborCents as number,
    priceOverrideCents: (data.priceOverrideCents ?? null) as number | null,
    recipe: (data.recipe ?? []) as RecipeLine[],
  };
}

// Admin-only view with cost data. Returns null when the service has no costing record.
export async function getServiceCosting(db: Firestore, tenantId: string, serviceId: string) {
  const snap = await db.doc(`tenants/${tenantId}/serviceCosting/${serviceId}`).get();
  if (!snap.exists) return null;
  const { tenantId: _tenantId, ...costing } = snap.data() ?? {};
  return { id: serviceId, ...costing };
}
