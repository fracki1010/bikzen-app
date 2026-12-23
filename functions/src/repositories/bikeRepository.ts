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

export interface BikePatch {
  brand?: string;
  model?: string;
  identifier?: string | null;
}

export interface BikeDetail {
  id: string;
  brand: string;
  model: string;
  identifier: string | null;
  customerId: string;
  customerName: string | null;
  totalSpentCents: number;
}

// Every bike in the workshop with its owner's name, for the Bicicletas list.
export async function listAllBikes(db: Firestore, tenantId: string) {
  const [bikes, customers] = await Promise.all([
    db.collection(`tenants/${tenantId}/bikes`).get(),
    db.collection(`tenants/${tenantId}/customers`).get(),
  ]);
  const names = new Map(customers.docs.map((doc) => [doc.id, doc.get("name") as string]));
  return bikes.docs
    .map((doc) => {
      const { brand, model, identifier, customerId } = doc.data();
      return {
        id: doc.id,
        brand: brand as string,
        model: model as string,
        identifier: (identifier as string | null | undefined) ?? null,
        customerId: customerId as string,
        customerName: names.get(customerId) ?? null,
      };
    })
    .sort((a, b) => `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`, "es"));
}

// Returns null when the bike does not exist in this tenant.
export async function getBike(db: Firestore, tenantId: string, bikeId: string): Promise<BikeDetail | null> {
  const snap = await db.doc(`tenants/${tenantId}/bikes/${bikeId}`).get();
  if (!snap.exists) return null;
  const { brand, model, identifier, customerId } = snap.data() ?? {};
  const owner = await db.doc(`tenants/${tenantId}/customers/${customerId}`).get();
  const jobs = await listBikeJobs(db, tenantId, bikeId);
  return {
    id: snap.id,
    brand,
    model,
    identifier: identifier ?? null,
    customerId,
    customerName: owner.exists ? (owner.get("name") as string) : null,
    totalSpentCents: jobs.reduce((sum, job) => sum + job.totalSaleCents, 0),
  };
}

// Returns false when the bike does not exist. The owner cannot change here.
export async function updateBike(db: Firestore, tenantId: string, bikeId: string, patch: BikePatch): Promise<boolean> {
  const ref = db.doc(`tenants/${tenantId}/bikes/${bikeId}`);
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.update({ ...patch });
  return true;
}

type StoredJob = {
  bikeId: string;
  date: string;
  notes?: string | null;
  detail?: string | null;
  lines: { name: string; salePriceCents: number }[];
  totalSaleCents: number;
  chargedSaleId?: string | null;
};

// Staff view of a job: names and sale prices only. Costs never leave through this shape.
function toStaffJob(id: string, data: StoredJob) {
  return {
    id,
    bikeId: data.bikeId,
    date: data.date,
    notes: data.notes ?? null,
    detail: data.detail ?? null,
    lines: data.lines.map(({ name, salePriceCents }) => ({ name, salePriceCents })),
    totalSaleCents: data.totalSaleCents,
    chargedSaleId: data.chargedSaleId ?? null,
  };
}

// Staff view of the history, newest first.
export async function listBikeJobs(db: Firestore, tenantId: string, bikeId: string) {
  const snap = await db
    .collection(`tenants/${tenantId}/jobs`)
    .where("bikeId", "==", bikeId)
    .orderBy("date", "desc")
    .get();
  return snap.docs.map((doc) => toStaffJob(doc.id, doc.data() as StoredJob));
}

// Returns null when the job does not exist in this tenant.
export async function getJob(db: Firestore, tenantId: string, jobId: string) {
  const snap = await db.doc(`tenants/${tenantId}/jobs/${jobId}`).get();
  if (!snap.exists) return null;
  return toStaffJob(snap.id, snap.data() as StoredJob);
}

// Admin-only view of a job's cost and profit. Returns null when the job does not exist.
export async function getJobCosting(db: Firestore, tenantId: string, jobId: string) {
  const snap = await db.doc(`tenants/${tenantId}/jobCosting/${jobId}`).get();
  if (!snap.exists) return null;
  const { tenantId: _tenantId, ...costing } = snap.data() ?? {};
  return { id: jobId, ...costing };
}

// Admin view of the editable money on a job: quick lines with their cost, and the total adjustment.
export async function getJobPricing(db: Firestore, tenantId: string, jobId: string) {
  const snap = await db.doc(`tenants/${tenantId}/jobs/${jobId}`).get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  return {
    customLines: (data.customLines ?? []) as { name: string; salePriceCents: number; costCents: number }[],
    adjustmentCents: (data.adjustmentCents ?? 0) as number,
    adjustmentReason: (data.adjustmentReason ?? null) as string | null,
  };
}

// Returns false when the job does not exist in this tenant. Only the owner-facing detail changes.
export async function updateJobDetail(db: Firestore, tenantId: string, jobId: string, detail: string | null): Promise<boolean> {
  const ref = db.doc(`tenants/${tenantId}/jobs/${jobId}`);
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.update({ detail });
  return true;
}

export interface BikeServiceEntry {
  saleId: string;
  createdAt: string;
  description: string;
  priceCents: number;
}

// The service lines of one sale that were done on this bike. Pure, so the history rule runs without Firestore.
export function bikeServiceEntries(
  sale: { id: string; createdAt: string; lines?: unknown[] },
  bikeId: string,
): BikeServiceEntry[] {
  return (sale.lines ?? []).flatMap((raw) => {
    const line = raw as { kind?: string; description?: string; unitPriceCents?: number; bikeId?: string | null };
    if (line.kind !== "service" || line.bikeId !== bikeId) return [];
    return [
      {
        saleId: sale.id,
        createdAt: sale.createdAt,
        description: line.description ?? "",
        priceCents: line.unitPriceCents ?? 0,
      },
    ];
  });
}

// Quick services sold for this bike, newest first.
export async function listBikeServices(db: Firestore, tenantId: string, bikeId: string): Promise<BikeServiceEntry[]> {
  const snap = await db
    .collection(`tenants/${tenantId}/sales`)
    .where("serviceBikeIds", "array-contains", bikeId)
    .get();
  return snap.docs
    .filter((doc) => doc.get("status") !== "cancelled")
    .flatMap((doc) =>
      bikeServiceEntries(
        { id: doc.id, createdAt: doc.get("createdAt") as string, lines: doc.get("lines") as unknown[] },
        bikeId,
      ),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
