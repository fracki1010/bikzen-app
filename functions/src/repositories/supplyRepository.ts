import type { Firestore } from "firebase-admin/firestore";

export type SupplyUnit = "unit" | "cm";

export interface SupplyInput {
  name: string;
  unit: SupplyUnit;
  unitCostCents: number;
  stockQuantity: number;
}

export async function createSupply(db: Firestore, tenantId: string, input: SupplyInput): Promise<string> {
  const ref = db.collection(`tenants/${tenantId}/supplies`).doc();
  await ref.set({ ...input, tenantId });
  return ref.id;
}
