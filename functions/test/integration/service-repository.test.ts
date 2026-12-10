import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createService } from "../../src/repositories/serviceRepository";
import { createSupply } from "../../src/repositories/supplyRepository";

// Runs against the Firestore emulator (FIRESTORE_EMULATOR_HOST set by emulators:exec).
const TENANT = "t-integration";
let db: Firestore;

beforeAll(() => {
  // Separate emulator project from the rules tests: they run in parallel and
  // clearFirestore() in one would wipe the data of the other.
  if (getApps().length === 0) initializeApp({ projectId: "demo-bikzen-integration" });
  db = getFirestore();
});

afterEach(async () => {
  await db.recursiveDelete(db.collection("tenants").doc(TENANT));
});

describe("service repository: transactional writes", () => {
  it("writes services and serviceCosting together in one transaction (AC3, AC4)", async () => {
    const supplyId = await createSupply(db, TENANT, {
      name: "Chain",
      unit: "unit",
      unitCostCents: 1500,
      stockQuantity: 10,
    });

    const serviceId = await createService(db, TENANT, {
      name: "Tune-up",
      laborCents: 2500,
      marginPercent: 40,
      priceOverrideCents: null,
      recipe: [{ supplyId, quantity: 1 }],
    });

    const service = await db.doc(`tenants/${TENANT}/services/${serviceId}`).get();
    const costing = await db.doc(`tenants/${TENANT}/serviceCosting/${serviceId}`).get();

    expect(service.exists).toBe(true);
    expect(service.data()).toMatchObject({ name: "Tune-up", active: true, salePriceCents: 5600 });

    expect(costing.exists).toBe(true);
    expect(costing.data()).toMatchObject({
      laborCents: 2500,
      marginPercent: 40,
      costCents: 4000,
      profitCents: 1600,
    });
  });

  it("does not write services when the costing write fails (AC4)", async () => {
    // Invalid recipe reference: the transaction must abort and leave no partial data.
    await expect(
      createService(db, TENANT, {
        name: "Broken",
        laborCents: 1000,
        marginPercent: 10,
        priceOverrideCents: null,
        recipe: [{ supplyId: "missing-supply", quantity: 1 }],
      }),
    ).rejects.toThrow();

    const services = await db.collection(`tenants/${TENANT}/services`).get();
    expect(services.empty).toBe(true);
  });
});
