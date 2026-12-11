import type { Firestore } from "firebase-admin/firestore";
import { recomputeServiceInTransaction } from "./serviceRepository.js";

// Firestore allows up to 500 writes per transaction; each service writes 2 docs.
const BATCH_SIZE = 100;

// Recomputes every service whose recipe uses the supply, in batches of one transaction each.
export async function recalculateServicesForSupply(db: Firestore, tenantId: string, supplyId: string): Promise<number> {
  const costings = await db
    .collection(`tenants/${tenantId}/serviceCosting`)
    .where("supplyIds", "array-contains", supplyId)
    .get();

  const ids = costings.docs.map((doc) => doc.id);
  for (let start = 0; start < ids.length; start += BATCH_SIZE) {
    const batch = ids.slice(start, start + BATCH_SIZE);
    await db.runTransaction(async (tx) => {
      for (const serviceId of batch) {
        await recomputeServiceInTransaction(db, tx, tenantId, serviceId, {});
      }
    });
  }
  return ids.length;
}
