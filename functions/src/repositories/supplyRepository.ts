import type { Firestore } from "firebase-admin/firestore";

// Stock, cost and purchases are in this unit; a liter or a kilo is used in thousandths (1 ml, 1 g).
export type SupplyUnit = "unit" | "cm" | "l" | "kg";

export interface SupplyInput {
  name: string;
  unit: SupplyUnit;
  unitCostCents: number;
  stockQuantity: number;
  // Null or absent: the supply is not sold at the counter.
  salePriceCents?: number | null;
}

export type SupplyPatch = Partial<SupplyInput>;

// Opening stock is recorded as an adjustment movement, so stock always has a history.
export async function createSupply(db: Firestore, tenantId: string, input: SupplyInput): Promise<string> {
  const ref = db.collection(`tenants/${tenantId}/supplies`).doc();
  const batch = db.batch();
  batch.set(ref, { ...input, salePriceCents: input.salePriceCents ?? null, tenantId });
  if (input.stockQuantity > 0) {
    batch.set(db.collection(`tenants/${tenantId}/supplyMovements`).doc(), {
      supplyId: ref.id,
      type: "adjustment",
      quantity: input.stockQuantity,
      reason: "other",
      note: "opening stock",
      createdAt: new Date().toISOString(),
      tenantId,
    });
  }
  await batch.commit();
  return ref.id;
}

// Returns false when the supply does not exist.
export async function updateSupply(
  db: Firestore,
  tenantId: string,
  supplyId: string,
  patch: SupplyPatch,
): Promise<boolean> {
  const ref = db.doc(`tenants/${tenantId}/supplies/${supplyId}`);
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.update({ ...patch });
  return true;
}

// Returns null when the supply does not exist in this tenant.
export async function getSupply(db: Firestore, tenantId: string, supplyId: string) {
  const snap = await db.doc(`tenants/${tenantId}/supplies/${supplyId}`).get();
  if (!snap.exists) return null;
  const { name, unit, unitCostCents, stockQuantity, salePriceCents } = snap.data() ?? {};
  return { id: snap.id, name, unit, unitCostCents, stockQuantity, salePriceCents: salePriceCents ?? null };
}

export async function listSupplies(db: Firestore, tenantId: string) {
  const snap = await db.collection(`tenants/${tenantId}/supplies`).get();
  return snap.docs.map((doc) => {
    const { name, unit, unitCostCents, stockQuantity, salePriceCents } = doc.data();
    return { id: doc.id, name, unit, unitCostCents, stockQuantity, salePriceCents: salePriceCents ?? null };
  });
}
