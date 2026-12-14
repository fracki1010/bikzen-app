import type { DocumentReference, Firestore } from "firebase-admin/firestore";
import { roundQuantity } from "@bikzen/shared";
import { ApiError } from "../errors.js";

// Quantity of one supply that one service really used in this job. Replaces the recipe amount for that pair.
export interface UsageLine {
  serviceId: string;
  supplyId: string;
  quantity: number;
}

// A quick line typed for this job only, not a catalog service. Its cost is optional.
export interface CustomLineInput {
  name: string;
  salePriceCents: number;
  costCents: number;
}

export interface JobInput {
  bikeId: string;
  serviceIds: string[];
  date: string;
  notes: string | null;
  detail?: string | null;
  usage?: UsageLine[];
  customLines?: CustomLineInput[];
  // Negative for a discount, positive for a surcharge, applied to the job total.
  adjustmentCents?: number;
  adjustmentReason?: string | null;
}

// Registers a job in one transaction. Each line copies the service name and sale price,
// and jobCosting copies the cost and profit, all as they are at this moment.
// Stock is consumed per service: every movement records which service used the supply.
export async function createJob(db: Firestore, tenantId: string, input: JobInput): Promise<string> {
  const customLines = input.customLines ?? [];
  if (input.serviceIds.length === 0 && customLines.length === 0) {
    throw new ApiError(400, "VALIDATION", "A job needs at least one service or quick line");
  }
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

    // Each consumption is one (service, supply) pair: the recipe amount, unless this job overrides it.
    const overrides = new Map<string, number>();
    for (const line of input.usage ?? []) {
      const service = services.find((s) => s.serviceId === line.serviceId);
      if (!service) throw new ApiError(400, "VALIDATION", `Usage refers to a service not in this job: ${line.serviceId}`);
      if (!service.recipe.some((r) => r.supplyId === line.supplyId)) {
        throw new ApiError(400, "VALIDATION", `Supply ${line.supplyId} is not in the recipe of service ${line.serviceId}`);
      }
      overrides.set(`${line.serviceId}:${line.supplyId}`, roundQuantity(line.quantity));
    }
    const consumptions = services.flatMap((service) =>
      service.recipe.map((line) => ({
        serviceId: service.serviceId,
        supplyId: line.supplyId,
        recipeQuantity: line.quantity,
        quantity: overrides.get(`${service.serviceId}:${line.supplyId}`) ?? line.quantity,
      })),
    );

    const need = new Map<string, number>();
    for (const consumption of consumptions) {
      need.set(consumption.supplyId, roundQuantity((need.get(consumption.supplyId) ?? 0) + consumption.quantity));
    }
    const supplySnaps = new Map<string, { ref: DocumentReference; stock: number; unitCostCents: number }>();
    for (const supplyId of need.keys()) {
      const ref = db.doc(`tenants/${tenantId}/supplies/${supplyId}`);
      const snap = await tx.get(ref);
      if (!snap.exists) throw new ApiError(400, "VALIDATION", `Supply not found: ${supplyId}`);
      const stock = snap.data()?.stockQuantity as number;
      const unitCostCents = snap.data()?.unitCostCents as number;
      if (roundQuantity(stock - (need.get(supplyId) ?? 0)) < 0) {
        throw new ApiError(409, "INSUFFICIENT_STOCK", `Not enough stock of ${supplyId}: need ${need.get(supplyId)}, have ${stock}`);
      }
      supplySnaps.set(supplyId, { ref, stock, unitCostCents });
    }

    // Cost follows what was really used: each quantity that differs from the recipe moves the
    // service cost by that difference at the supply's unit cost.
    const costByService = new Map(services.map((s) => [s.serviceId, s.costCents]));
    for (const consumption of consumptions) {
      const delta = roundQuantity(consumption.quantity - consumption.recipeQuantity);
      if (delta === 0) continue;
      const unitCostCents = supplySnaps.get(consumption.supplyId)!.unitCostCents;
      costByService.set(
        consumption.serviceId,
        costByService.get(consumption.serviceId)! + delta * unitCostCents,
      );
    }
    for (const [serviceId, cost] of costByService) costByService.set(serviceId, Math.round(cost));
    const profitOf = (serviceId: string, salePriceCents: number) => salePriceCents - costByService.get(serviceId)!;

    const adjustmentCents = input.adjustmentCents ?? 0;
    const servicesSaleCents = services.reduce((sum, s) => sum + s.salePriceCents, 0);
    const customSaleCents = customLines.reduce((sum, line) => sum + line.salePriceCents, 0);
    const customCostCents = customLines.reduce((sum, line) => sum + line.costCents, 0);
    const totalSaleCents = servicesSaleCents + customSaleCents + adjustmentCents;
    if (totalSaleCents < 0) throw new ApiError(400, "VALIDATION", "The discount cannot make the job total negative");
    const totalCostCents = services.reduce((sum, s) => sum + costByService.get(s.serviceId)!, 0) + customCostCents;
    const totalProfitCents = totalSaleCents - totalCostCents;

    tx.set(jobRef, {
      bikeId: input.bikeId,
      customerId,
      date: input.date,
      notes: input.notes,
      detail: input.detail ?? null,
      lines: [
        ...services.map(({ serviceId, name, salePriceCents }) => ({ serviceId, name, salePriceCents })),
        ...customLines.map(({ name, salePriceCents }) => ({ serviceId: null, name, salePriceCents })),
      ],
      customLines: customLines.map(({ name, salePriceCents, costCents }) => ({ name, salePriceCents, costCents })),
      adjustmentCents,
      adjustmentReason: input.adjustmentReason ?? null,
      totalSaleCents,
      tenantId,
    });
    for (const [supplyId, quantity] of need) {
      const supply = supplySnaps.get(supplyId)!;
      tx.update(supply.ref, { stockQuantity: roundQuantity(supply.stock - quantity) });
    }
    for (const consumption of consumptions) {
      tx.set(db.collection(`tenants/${tenantId}/supplyMovements`).doc(), {
        supplyId: consumption.supplyId,
        type: "consumption",
        quantity: -consumption.quantity,
        serviceId: consumption.serviceId,
        jobId: jobRef.id,
        createdAt: new Date().toISOString(),
        tenantId,
      });
    }
    tx.set(costingRef, {
      lines: services.map(({ serviceId, salePriceCents }) => ({
        serviceId,
        costCents: costByService.get(serviceId)!,
        profitCents: profitOf(serviceId, salePriceCents),
      })),
      totalCostCents,
      totalProfitCents,
      tenantId,
    });
    return jobRef.id;
  });
}

export interface JobPricingInput {
  customLines: CustomLineInput[];
  adjustmentCents: number;
  adjustmentReason: string | null;
}

// Edits the quick lines and the total adjustment of a registered job. Services and their stock
// consumption stay as they were registered. Returns false when the job does not exist.
export async function updateJobPricing(db: Firestore, tenantId: string, jobId: string, input: JobPricingInput): Promise<boolean> {
  const jobRef = db.doc(`tenants/${tenantId}/jobs/${jobId}`);
  const costingRef = db.doc(`tenants/${tenantId}/jobCosting/${jobId}`);

  return db.runTransaction(async (tx) => {
    const [jobSnap, costingSnap] = await Promise.all([tx.get(jobRef), tx.get(costingRef)]);
    if (!jobSnap.exists) return false;
    const job = jobSnap.data() ?? {};
    const costing = costingSnap.data() ?? {};

    const serviceLines = ((job.lines ?? []) as { serviceId: string | null; name: string; salePriceCents: number }[]).filter(
      (line) => line.serviceId !== null,
    );
    const serviceSaleCents = serviceLines.reduce((sum, line) => sum + line.salePriceCents, 0);
    const serviceCostCents = ((costing.lines ?? []) as { costCents: number }[]).reduce((sum, line) => sum + line.costCents, 0);

    const customSaleCents = input.customLines.reduce((sum, line) => sum + line.salePriceCents, 0);
    const customCostCents = input.customLines.reduce((sum, line) => sum + line.costCents, 0);
    const totalSaleCents = serviceSaleCents + customSaleCents + input.adjustmentCents;
    if (totalSaleCents < 0) throw new ApiError(400, "VALIDATION", "The discount cannot make the job total negative");
    const totalCostCents = serviceCostCents + customCostCents;

    tx.update(jobRef, {
      lines: [
        ...serviceLines,
        ...input.customLines.map(({ name, salePriceCents }) => ({ serviceId: null, name, salePriceCents })),
      ],
      customLines: input.customLines.map(({ name, salePriceCents, costCents }) => ({ name, salePriceCents, costCents })),
      adjustmentCents: input.adjustmentCents,
      adjustmentReason: input.adjustmentReason,
      totalSaleCents,
    });
    tx.update(costingRef, { totalCostCents, totalProfitCents: totalSaleCents - totalCostCents });
    return true;
  });
}
