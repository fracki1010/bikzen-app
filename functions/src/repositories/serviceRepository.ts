import type { Firestore } from "firebase-admin/firestore";
import { costCents, profitCents, salePriceCents } from "@bikzen/shared";

export interface RecipeLine {
  supplyId: string;
  quantity: number;
}

export interface ServiceInput {
  name: string;
  laborCents: number;
  marginPercent: number;
  priceOverrideCents: number | null;
  recipe: RecipeLine[];
}

// Writes services and serviceCosting in one transaction. The cost snapshot is
// computed from the supplies read inside the same transaction.
export async function createService(db: Firestore, tenantId: string, input: ServiceInput): Promise<string> {
  const serviceRef = db.collection(`tenants/${tenantId}/services`).doc();
  const costingRef = db.collection(`tenants/${tenantId}/serviceCosting`).doc(serviceRef.id);

  return db.runTransaction(async (tx) => {
    const lines = await Promise.all(
      input.recipe.map(async (line) => {
        const supplySnap = await tx.get(db.doc(`tenants/${tenantId}/supplies/${line.supplyId}`));
        if (!supplySnap.exists) throw new Error(`Supply not found: ${line.supplyId}`);
        return { unitCostCents: supplySnap.data()?.unitCostCents as number, quantity: line.quantity };
      }),
    );

    const cost = costCents(input.laborCents, lines);
    const sale = salePriceCents(cost, input.marginPercent, input.priceOverrideCents);

    tx.set(serviceRef, { name: input.name, active: true, salePriceCents: sale, tenantId });
    tx.set(costingRef, {
      laborCents: input.laborCents,
      marginPercent: input.marginPercent,
      priceOverrideCents: input.priceOverrideCents,
      recipe: input.recipe,
      costCents: cost,
      profitCents: profitCents(sale, cost),
      tenantId,
    });
    return serviceRef.id;
  });
}
