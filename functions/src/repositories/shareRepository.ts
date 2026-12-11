import { randomBytes } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { listBikeJobs } from "./bikeRepository.js";

// Read-only share link for one bike. The token is 192 random bits, so it cannot be guessed.
// shareLinks/{token} is what the public endpoint looks up; the bike keeps its current token.
export interface ShareState {
  enabled: boolean;
  token: string | null;
}

const newToken = () => randomBytes(24).toString("base64url");

// Returns null when the bike does not exist in this tenant.
export async function getShare(db: Firestore, tenantId: string, bikeId: string): Promise<ShareState | null> {
  const snap = await db.doc(`tenants/${tenantId}/bikes/${bikeId}`).get();
  if (!snap.exists) return null;
  return { enabled: snap.get("shareEnabled") === true, token: (snap.get("shareToken") as string | undefined) ?? null };
}

// Creates a new token and invalidates the previous one. Returns null when the bike does not exist.
export async function regenerateShare(db: Firestore, tenantId: string, bikeId: string): Promise<string | null> {
  const bikeRef = db.doc(`tenants/${tenantId}/bikes/${bikeId}`);
  const snap = await bikeRef.get();
  if (!snap.exists) return null;

  const batch = db.batch();
  const previous = snap.get("shareToken") as string | undefined;
  if (previous) batch.delete(db.doc(`shareLinks/${previous}`));
  const token = newToken();
  batch.set(db.doc(`shareLinks/${token}`), { tenantId, bikeId });
  batch.update(bikeRef, { shareToken: token, shareEnabled: true });
  await batch.commit();
  return token;
}

// Enables or disables the current link. Enabling a bike that never had a link creates one.
// Returns false when the bike does not exist.
export async function setShareEnabled(db: Firestore, tenantId: string, bikeId: string, enabled: boolean): Promise<boolean> {
  const state = await getShare(db, tenantId, bikeId);
  if (!state) return false;
  if (enabled && !state.token) {
    await regenerateShare(db, tenantId, bikeId);
    return true;
  }
  await db.doc(`tenants/${tenantId}/bikes/${bikeId}`).update({ shareEnabled: enabled });
  return true;
}

export interface SharedJob {
  date: string;
  detail: string | null;
  services: string[];
  amountCents: number;
}

export interface SharedBike {
  brand: string;
  model: string;
  identifier: string | null;
  jobs: SharedJob[];
  totalSpentCents: number;
}

// Public view: bike data, services by date and what was spent. No notes, costs, owner or other bikes.
// Returns null when the token is unknown, disabled or was replaced.
export async function getSharedBike(db: Firestore, token: string): Promise<SharedBike | null> {
  const link = await db.doc(`shareLinks/${token}`).get();
  if (!link.exists) return null;
  const { tenantId, bikeId } = link.data() as { tenantId: string; bikeId: string };

  const bike = await db.doc(`tenants/${tenantId}/bikes/${bikeId}`).get();
  if (!bike.exists || bike.get("shareEnabled") !== true || bike.get("shareToken") !== token) return null;

  const jobs = await listBikeJobs(db, tenantId, bikeId);
  return {
    brand: bike.get("brand") as string,
    model: bike.get("model") as string,
    identifier: (bike.get("identifier") as string | undefined) ?? null,
    jobs: jobs.map((job) => ({
      date: job.date,
      detail: job.detail ?? null,
      services: job.lines.map((line) => line.name),
      amountCents: job.totalSaleCents,
    })),
    totalSpentCents: jobs.reduce((sum, job) => sum + job.totalSaleCents, 0),
  };
}
