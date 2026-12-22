import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createService } from "../../src/repositories/serviceRepository";
import { createSupply } from "../../src/repositories/supplyRepository";
import { createJob } from "../../src/repositories/jobRepository";
import { recordPurchase } from "../../src/repositories/inventoryRepository";

const TENANT = "t-inventory";
let db: Firestore;

beforeAll(() => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-integration" });
  db = getFirestore();
});

afterEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(TENANT));
});

async function seedBike(): Promise<string> {
  await db.doc(`tenants/${TENANT}/customers/c1`).set({ name: "Ana", nameLower: "ana", phone: "3511234567", active: true, tenantId: TENANT });
  await db.doc(`tenants/${TENANT}/bikes/b1`).set({ customerId: "c1", brand: "Oxford", model: "Rutero", identifier: null, tenantId: TENANT });
  return "b1";
}

async function stockOf(supplyId: string): Promise<number> {
  return (await db.doc(`tenants/${TENANT}/supplies/${supplyId}`).get()).data()?.stockQuantity as number;
}

describe("purchases", () => {
  it("10 units for 1500 give unit cost 150 and raise stock by 10 (AC: purchase)", async () => {
    const supplyId = await createSupply(db, TENANT, { name: "Pastilla", unit: "unit", unitCostCents: 0, stockQuantity: 0 });

    await recordPurchase(db, TENANT, supplyId, { quantity: 10, totalCostCents: 1500 }, { uid: "u-admin", name: null });

    const supply = await db.doc(`tenants/${TENANT}/supplies/${supplyId}`).get();
    expect(supply.data()).toMatchObject({ stockQuantity: 10, unitCostCents: 150 });
  });

  it("creating a supply with stock writes an opening movement (AC: movement history)", async () => {
    const supplyId = await createSupply(db, TENANT, { name: "Cable", unit: "cm", unitCostCents: 20, stockQuantity: 500 });

    const movements = await db.collection(`tenants/${TENANT}/supplyMovements`).where("supplyId", "==", supplyId).get();
    expect(movements.docs.map((d) => d.data())).toEqual([
      expect.objectContaining({ type: "adjustment", quantity: 500, reason: "other" }),
    ]);
  });
});

describe("stock discount when registering a job", () => {
  it("a job that uses 2 units lowers stock from 10 to 8 and records a consumption of 2 (AC: discount)", async () => {
    const bikeId = await seedBike();
    const supplyId = await createSupply(db, TENANT, { name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 10 });
    const serviceId = await createService(db, TENANT, {
      name: "Frenos",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [{ supplyId, quantity: 2 }],
    });

    const jobId = await createJob(db, TENANT, { bikeId, serviceIds: [serviceId], date: "2026-12-10", notes: null });

    expect(await stockOf(supplyId)).toBe(8);
    const consumption = await db
      .collection(`tenants/${TENANT}/supplyMovements`)
      .where("jobId", "==", jobId)
      .get();
    expect(consumption.docs.map((d) => d.data())).toEqual([
      expect.objectContaining({ type: "consumption", supplyId, quantity: -2 }),
    ]);
  });

  it("a job that needs more stock than available is rejected and changes nothing (AC: block)", async () => {
    const bikeId = await seedBike();
    const supplyId = await createSupply(db, TENANT, { name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 1 });
    const serviceId = await createService(db, TENANT, {
      name: "Frenos",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [{ supplyId, quantity: 2 }],
    });

    await expect(createJob(db, TENANT, { bikeId, serviceIds: [serviceId], date: "2026-12-10", notes: null })).rejects.toMatchObject({
      status: 409,
      code: "INSUFFICIENT_STOCK",
    });
    expect(await stockOf(supplyId)).toBe(1);
  });

  it("when one of two supplies is short, neither changes (AC: all or nothing)", async () => {
    const bikeId = await seedBike();
    const plenty = await createSupply(db, TENANT, { name: "Cable", unit: "cm", unitCostCents: 20, stockQuantity: 100 });
    const scarce = await createSupply(db, TENANT, { name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 1 });
    const serviceId = await createService(db, TENANT, {
      name: "Frenos",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [
        { supplyId: plenty, quantity: 10 },
        { supplyId: scarce, quantity: 2 },
      ],
    });

    await expect(createJob(db, TENANT, { bikeId, serviceIds: [serviceId], date: "2026-12-10", notes: null })).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
    });
    expect(await stockOf(plenty)).toBe(100);
    expect(await stockOf(scarce)).toBe(1);
  });

  it("two jobs competing for the last units: only one succeeds (AC: concurrency)", async () => {
    const bikeId = await seedBike();
    const supplyId = await createSupply(db, TENANT, { name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 2 });
    const serviceId = await createService(db, TENANT, {
      name: "Frenos",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [{ supplyId, quantity: 2 }],
    });

    const results = await Promise.allSettled([
      createJob(db, TENANT, { bikeId, serviceIds: [serviceId], date: "2026-12-10", notes: "first" }),
      createJob(db, TENANT, { bikeId, serviceIds: [serviceId], date: "2026-12-10", notes: "second" }),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await stockOf(supplyId)).toBe(0);
  });
});
