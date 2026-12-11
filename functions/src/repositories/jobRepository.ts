import type { DocumentReference, Firestore } from "firebase-admin/firestore";
import { roundQuantity } from "@bikzen/shared";
import { ApiError } from "../errors.js";

export interface JobInput {
  bikeId: string;
  serviceIds: string[];
  date: string;
  notes: string | null;
  detail?: string | null;
}

// Registers a job in one transaction. Each line copies the service name and sale price,
// and jobCosting copies the cost and profit, all as they are at this moment.
export async function createJob(db: Firestore, tenantId: string, input: JobInput): Promise<string> {
  if (input.serviceIds.length === 0) throw new ApiError(400, "VALIDATION", "A job needs at least one service");
  if (new Set(input.serviceIds).size !== input.serviceIds.length) {
    throw new ApiError(400, "VALIDATION", "A service can appear only once per job");
  }

  const jobRef = db.collection(`tenants/${tenantId}/jobs`).doc();
  const costingRef = db.collection(`tenants/${tenantId}/jobCosting`).doc(jobRef.id);

  return db.runTransaction(async (tx) => {
    const bikeSnap = await tx.get(db.doc(`tenants/${tenantId}/bikes/${input.bikeId}`));
    if (!bikeSnap.exists) throw new ApiError(404, "NOT_FOUND", "Bike not found");
    const customerId = bikeSnap.data()?.customerId as string;

    const services = await Promise.all(
      input.serviceIds.map(async (serviceId) => {
        const [serviceSnap, costingSnap] = await Promise.all([
          tx.get(db.doc(`tenants/${tenantId}/services/${serviceId}`)),
          tx.get(db.doc(`tenants/${tenantId}/serviceCosting/${serviceId}`)),
        ]);
        if (!serviceSnap.exists || serviceSnap.data()?.active !== true) {
          throw new ApiError(400, "VALIDATION", `Service not available: ${serviceId}`);
        }
        if (!costingSnap.exists) throw new ApiError(400, "VALIDATION", `Service has no costing: ${serviceId}`);
        const service = serviceSnap.data() ?? {};
        const costing = costingSnap.data() ?? {};
        return {
          serviceId,
          name: service.name as string,
          salePriceCents: service.salePriceCents as number,
          costCents: costing.costCents as number,
          profitCents: costing.profitCents as number,
          recipe: (costing.recipe ?? []) as { supplyId: string; quantity: number }[],
        };
      }),
    );

    const need = new Map<string, number>();
    for (const service of services) {
      for (const line of service.recipe) {
        need.set(line.supplyId, roundQuantity((need.get(line.supplyId) ?? 0) + line.quantity));
      }
    }
    const supplySnaps = new Map<string, { ref: DocumentReference; stock: number }>();
    for (const supplyId of need.keys()) {
      const ref = db.doc(`tenants/${tenantId}/supplies/${supplyId}`);
      const snap = await tx.get(ref);
      if (!snap.exists) throw new ApiError(400, "VALIDATION", `Supply not found: ${supplyId}`);
      const stock = snap.data()?.stockQuantity as number;
      if (roundQuantity(stock - (need.get(supplyId) ?? 0)) < 0) {
        throw new ApiError(409, "INSUFFICIENT_STOCK", `Not enough stock of ${supplyId}: need ${need.get(supplyId)}, have ${stock}`);
      }
      supplySnaps.set(supplyId, { ref, stock });
    }

    const totalSaleCents = services.reduce((sum, s) => sum + s.salePriceCents, 0);
    const totalCostCents = services.reduce((sum, s) => sum + s.costCents, 0);
    const totalProfitCents = services.reduce((sum, s) => sum + s.profitCents, 0);

    tx.set(jobRef, {
      bikeId: input.bikeId,
      customerId,
      date: input.date,
      notes: input.notes,
      detail: input.detail ?? null,
      lines: services.map(({ serviceId, name, salePriceCents }) => ({ serviceId, name, salePriceCents })),
      totalSaleCents,
      tenantId,
    });
    for (const [supplyId, quantity] of need) {
      const supply = supplySnaps.get(supplyId)!;
      tx.update(supply.ref, { stockQuantity: roundQuantity(supply.stock - quantity) });
      tx.set(db.collection(`tenants/${tenantId}/supplyMovements`).doc(), {
        supplyId,
        type: "consumption",
        quantity: -quantity,
        jobId: jobRef.id,
        createdAt: new Date().toISOString(),
        tenantId,
      });
    }
    tx.set(costingRef, {
      lines: services.map(({ serviceId, costCents, profitCents }) => ({ serviceId, costCents, profitCents })),
      totalCostCents,
      totalProfitCents,
      tenantId,
    });
    return jobRef.id;
  });
}
