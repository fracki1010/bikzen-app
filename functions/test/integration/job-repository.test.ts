import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createService, updateService } from "../../src/repositories/serviceRepository";
import { createSupply, updateSupply } from "../../src/repositories/supplyRepository";
import { recalculateServicesForSupply } from "../../src/repositories/recalcRepository";
import { createJob } from "../../src/repositories/jobRepository";

const TENANT = "t-jobs";
let db: Firestore;

beforeAll(() => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-integration" });
  db = getFirestore();
});

afterEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(TENANT));
});

describe("job registration snapshot", () => {
  it("keeps the cost, price and profit of a registered job when prices change later (AC4)", async () => {
    const supplyId = await createSupply(db, TENANT, { name: "Chain", unit: "unit", unitCostCents: 1500, stockQuantity: 10 });
    // Labor 25.00 + chain 15.00 = cost 40.00; 40% margin -> sale 56.00, profit 16.00.
    const serviceId = await createService(db, TENANT, {
      name: "Tune-up",
      laborCents: 2500,
      marginPercent: 40,
      priceOverrideCents: null,
      recipe: [{ supplyId, quantity: 1 }],
    });
    await db.doc(`tenants/${TENANT}/customers/c1`).set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true, tenantId: TENANT });
    await db.doc(`tenants/${TENANT}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: "blue", tenantId: TENANT });

    const jobId = await createJob(db, TENANT, {
      bikeId: "b1",
      serviceIds: [serviceId],
      date: "2026-12-10",
      notes: null,
    });

    // Prices change after registration: chain 15.00 -> 18.00 and margin 40% -> 10%.
    await updateSupply(db, TENANT, supplyId, { unitCostCents: 1800 });
    await recalculateServicesForSupply(db, TENANT, supplyId);
    await updateService(db, TENANT, serviceId, { marginPercent: 10 });

    const job = await db.doc(`tenants/${TENANT}/jobs/${jobId}`).get();
    const costing = await db.doc(`tenants/${TENANT}/jobCosting/${jobId}`).get();

    expect(job.data()).toMatchObject({ totalSaleCents: 5600, bikeId: "b1" });
    expect(job.data()?.lines).toEqual([{ serviceId, name: "Tune-up", salePriceCents: 5600 }]);
    expect(costing.data()).toMatchObject({ totalCostCents: 4000, totalProfitCents: 1600 });
  });
});
