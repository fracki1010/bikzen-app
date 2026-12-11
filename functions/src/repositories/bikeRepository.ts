import type { Firestore } from "firebase-admin/firestore";
import { customerExists } from "./customerRepository.js";
import { ApiError } from "../errors.js";

export interface BikeInput {
  customerId: string;
  brand: string;
  model: string;
  identifier: string | null;
}

export async function createBike(db: Firestore, tenantId: string, input: BikeInput): Promise<string> {
  if (!(await customerExists(db, tenantId, input.customerId))) {
    throw new ApiError(404, "NOT_FOUND", "Customer not found");
  }
  const ref = db.collection(`tenants/${tenantId}/bikes`).doc();
  await ref.set({ ...input, tenantId });
  return ref.id;
}

export async function listBikesForCustomer(db: Firestore, tenantId: string, customerId: string) {
  const snap = await db.collection(`tenants/${tenantId}/bikes`).where("customerId", "==", customerId).get();
  return snap.docs.map((doc) => {
    const { brand, model, identifier } = doc.data();
    return { id: doc.id, brand, model, identifier };
  });
}

// Staff view of the history: names and sale prices only, newest first.
export async function listBikeJobs(db: Firestore, tenantId: string, bikeId: string) {
  const snap = await db
    .collection(`tenants/${tenantId}/jobs`)
    .where("bikeId", "==", bikeId)
    .orderBy("date", "desc")
    .get();
  return snap.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      date: data.date as string,
      notes: (data.notes as string | null) ?? null,
      lines: (data.lines as { name: string; salePriceCents: number }[]).map(({ name, salePriceCents }) => ({
        name,
        salePriceCents,
      })),
      totalSaleCents: data.totalSaleCents as number,
    };
  });
}

// Admin-only view of a job's cost and profit. Returns null when the job does not exist.
export async function getJobCosting(db: Firestore, tenantId: string, jobId: string) {
  const snap = await db.doc(`tenants/${tenantId}/jobCosting/${jobId}`).get();
  if (!snap.exists) return null;
  const { tenantId: _tenantId, ...costing } = snap.data() ?? {};
  return { id: jobId, ...costing };
}
