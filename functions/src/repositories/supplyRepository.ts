import type { DocumentData, Firestore, Transaction } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";

// Stock, cost and purchases are in this unit; a liter or a kilo is used in thousandths (1 ml, 1 g).
export type SupplyUnit = "unit" | "cm" | "l" | "kg";

export interface SupplyInput {
  name: string;
  unit: SupplyUnit;
  unitCostCents: number;
  stockQuantity: number;
  // Null or absent: the supply is not sold at the counter.
  salePriceCents?: number | null;
  // Null or absent: the supply never counts as low stock.
  minStockQuantity?: number | null;
  // How many bikes one unit serves. Only for showing what is left of the open unit.
  bikesPerUnit?: number | null;
}

export type SupplyPatch = Partial<SupplyInput>;

// Same name: capitals, accents and extra spaces do not count.
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

// Runs inside the transaction that writes the name, so two requests at once cannot store it twice.
async function assertNameIsFree(db: Firestore, tx: Transaction, tenantId: string, name: string, exceptId?: string): Promise<void> {
  const snap = await tx.get(db.collection(`tenants/${tenantId}/supplies`).select("name"));
  if (snap.docs.some((doc) => doc.id !== exceptId && nameKey(String(doc.data().name)) === nameKey(name))) {
    throw new ApiError(409, "DUPLICATE", "A supply with this name already exists");
  }
}

// Opening stock is recorded as an adjustment movement, so stock always has a history.
export async function createSupply(db: Firestore, tenantId: string, input: SupplyInput): Promise<string> {
  const ref = db.collection(`tenants/${tenantId}/supplies`).doc();
  await db.runTransaction(async (tx) => {
    await assertNameIsFree(db, tx, tenantId, input.name);
    tx.set(ref, {
      ...input,
      salePriceCents: input.salePriceCents ?? null,
      minStockQuantity: input.minStockQuantity ?? null,
      bikesPerUnit: input.bikesPerUnit ?? null,
      tenantId,
    });
    if (input.stockQuantity > 0) {
      tx.set(db.collection(`tenants/${tenantId}/supplyMovements`).doc(), {
        supplyId: ref.id,
        type: "adjustment",
        quantity: input.stockQuantity,
        reason: "other",
        note: "opening stock",
        createdAt: new Date().toISOString(),
        tenantId,
      });
    }
  });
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
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    // Names repeated before this check existed stay editable: only a different name is checked.
    if (patch.name !== undefined && nameKey(patch.name) !== nameKey(String(snap.data()?.name))) {
      await assertNameIsFree(db, tx, tenantId, patch.name, supplyId);
    }
    tx.update(ref, { ...patch });
    return true;
  });
}

function supplyView(id: string, data: DocumentData) {
  const { name, unit, unitCostCents, stockQuantity, salePriceCents, minStockQuantity, bikesPerUnit } = data;
  return {
    id,
    name,
    unit,
    unitCostCents,
    stockQuantity,
    salePriceCents: salePriceCents ?? null,
    minStockQuantity: minStockQuantity ?? null,
    bikesPerUnit: bikesPerUnit ?? null,
  };
}

// Returns null when the supply does not exist in this tenant.
export async function getSupply(db: Firestore, tenantId: string, supplyId: string) {
  const snap = await db.doc(`tenants/${tenantId}/supplies/${supplyId}`).get();
  if (!snap.exists) return null;
  return supplyView(snap.id, snap.data() ?? {});
}

export async function listSupplies(db: Firestore, tenantId: string) {
  const snap = await db.collection(`tenants/${tenantId}/supplies`).get();
  return snap.docs.map((doc) => supplyView(doc.id, doc.data()));
}
