import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";

export interface JobInput {
  bikeId: string;
  serviceIds: string[];
  date: string;
  notes: string | null;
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
        };
      }),
    );

    const totalSaleCents = services.reduce((sum, s) => sum + s.salePriceCents, 0);
    const totalCostCents = services.reduce((sum, s) => sum + s.costCents, 0);
    const totalProfitCents = services.reduce((sum, s) => sum + s.profitCents, 0);

    tx.set(jobRef, {
      bikeId: input.bikeId,
      customerId,
      date: input.date,
      notes: input.notes,
      lines: services.map(({ serviceId, name, salePriceCents }) => ({ serviceId, name, salePriceCents })),
      totalSaleCents,
      tenantId,
    });
    tx.set(costingRef, {
      lines: services.map(({ serviceId, costCents, profitCents }) => ({ serviceId, costCents, profitCents })),
      totalCostCents,
      totalProfitCents,
      tenantId,
    });
    return jobRef.id;
  });
}
