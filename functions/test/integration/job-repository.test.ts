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

describe("per-service supply usage", () => {
  it("uses the typed quantity for one service, records the service and recalculates its cost", async () => {
    const supplyId = await createSupply(db, TENANT, { name: "Cable", unit: "unit", unitCostCents: 100, stockQuantity: 10 });
    // Labor 10.00 + one cable 1.00 = recipe cost 11.00; margin 100% -> sale 22.00.
    const serviceId = await createService(db, TENANT, {
      name: "Frenos",
      laborCents: 1000,
      marginPercent: 100,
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
      usage: [{ serviceId, supplyId, quantity: 4 }],
    });

    const supply = await db.doc(`tenants/${TENANT}/supplies/${supplyId}`).get();
    expect(supply.data()?.stockQuantity).toBe(6);
    // Four cables at 1.00 instead of one: cost 10.00 + 4.00 = 14.00, profit 22.00 - 14.00 = 8.00.
    const costing = await db.doc(`tenants/${TENANT}/jobCosting/${jobId}`).get();
    expect(costing.data()).toMatchObject({
      totalCostCents: 1400,
      totalProfitCents: 800,
      lines: [{ serviceId, costCents: 1400, profitCents: 800 }],
    });
    const movements = await db.collection(`tenants/${TENANT}/supplyMovements`).where("jobId", "==", jobId).get();
    expect(movements.docs.map((doc) => doc.data())).toMatchObject([
      { supplyId, type: "consumption", quantity: -4, serviceId },
    ]);
  });

  it("rejects an override for a supply that is not in the service recipe", async () => {
    const recipeSupply = await createSupply(db, TENANT, { name: "Cable", unit: "unit", unitCostCents: 100, stockQuantity: 10 });
    const otherSupply = await createSupply(db, TENANT, { name: "Grasa", unit: "unit", unitCostCents: 100, stockQuantity: 10 });
    const serviceId = await createService(db, TENANT, {
      name: "Frenos",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [{ supplyId: recipeSupply, quantity: 1 }],
    });
    await db.doc(`tenants/${TENANT}/customers/c1`).set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true, tenantId: TENANT });
    await db.doc(`tenants/${TENANT}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: "blue", tenantId: TENANT });

    await expect(
      createJob(db, TENANT, {
        bikeId: "b1",
        serviceIds: [serviceId],
        date: "2026-12-10",
        notes: null,
        usage: [{ serviceId, supplyId: otherSupply, quantity: 2 }],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
