import type { Firestore } from "firebase-admin/firestore";

export type SupplyUnit = "unit" | "cm";

export interface SupplyInput {
  name: string;
  unit: SupplyUnit;
  unitCostCents: number;
  stockQuantity: number;
}

export type SupplyPatch = Partial<SupplyInput>;

export async function createSupply(db: Firestore, tenantId: string, input: SupplyInput): Promise<string> {
  const ref = db.collection(`tenants/${tenantId}/supplies`).doc();
  await ref.set({ ...input, tenantId });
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
