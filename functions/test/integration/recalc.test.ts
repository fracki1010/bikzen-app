import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createService } from "../../src/repositories/serviceRepository";
import { createSupply, updateSupply } from "../../src/repositories/supplyRepository";
import { recalculateServicesForSupply } from "../../src/repositories/recalcRepository";

const TENANT = "t-recalc";
let db: Firestore;

beforeAll(() => {
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-integration" });
  db = getFirestore();
});

afterEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(TENANT));
});

describe("supply cost change recalculation", () => {
  it("updates services that use the supply and leaves other services unchanged (AC3)", async () => {
    const supplyId = await createSupply(db, TENANT, {
      name: "Chain",
      unit: "unit",
      unitCostCents: 1500,
      stockQuantity: 10,
    });
    // Labor 25.00 + chain 15.00 = 40.00 cost; 40% margin -> sale 56.00, profit 16.00.
    const usingId = await createService(db, TENANT, {
      name: "Tune-up",
      laborCents: 2500,
      marginPercent: 40,
      priceOverrideCents: null,
      recipe: [{ supplyId, quantity: 1 }],
    });
    // Labor only: does not use the chain.
    const otherId = await createService(db, TENANT, {
      name: "Inspection",
      laborCents: 1000,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [],
    });

    // Chain goes from 15.00 to 18.00: cost 25.00 + 18.00 = 43.00, 40% margin -> sale 60.20, profit 17.20.
    await updateSupply(db, TENANT, supplyId, { unitCostCents: 1800 });
    await recalculateServicesForSupply(db, TENANT, supplyId);

    const usingService = await db.doc(`tenants/${TENANT}/services/${usingId}`).get();
    const usingCosting = await db.doc(`tenants/${TENANT}/serviceCosting/${usingId}`).get();
    expect(usingService.data()).toMatchObject({ salePriceCents: 6020 });
    expect(usingCosting.data()).toMatchObject({ costCents: 4300, profitCents: 1720 });

    const otherService = await db.doc(`tenants/${TENANT}/services/${otherId}`).get();
    const otherCosting = await db.doc(`tenants/${TENANT}/serviceCosting/${otherId}`).get();
    expect(otherService.data()).toMatchObject({ salePriceCents: 1100 });
    expect(otherCosting.data()).toMatchObject({ costCents: 1000, profitCents: 100 });
  });
});
