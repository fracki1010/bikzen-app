import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";

export interface CustomerInput {
  name: string;
  phone: string;
}

export interface CustomerSummary {
  id: string;
  name: string;
  phone: string;
  active: boolean;
}

export interface CustomerPatch extends Partial<CustomerInput> {
  active?: boolean;
}

// Phones are stored as digits only, so "351-123-4567" and "3511234567" match.
export const normalizePhone = (phone: string) => phone.replace(/\D/g, "");

export async function createCustomer(db: Firestore, tenantId: string, input: CustomerInput): Promise<string> {
  const ref = db.collection(`tenants/${tenantId}/customers`).doc();
  await ref.set({
    name: input.name,
    nameLower: input.name.toLowerCase(),
    phone: normalizePhone(input.phone),
    active: true,
    tenantId,
  });
  return ref.id;
}

// Returns false when the customer does not exist in this tenant.
export async function updateCustomer(
  db: Firestore,
  tenantId: string,
  customerId: string,
  patch: CustomerPatch,
): Promise<boolean> {
  const ref = db.doc(`tenants/${tenantId}/customers/${customerId}`);
  const snap = await ref.get();
  if (!snap.exists) return false;
  const update: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    update.name = patch.name;
    update.nameLower = patch.name.toLowerCase();
  }
  if (patch.phone !== undefined) update.phone = normalizePhone(patch.phone);
  if (patch.active !== undefined) update.active = patch.active;
  await ref.update(update);
  return true;
}

// Returns null when the customer does not exist in this tenant. Inactive customers are still readable.
export async function getCustomer(db: Firestore, tenantId: string, customerId: string): Promise<CustomerSummary | null> {
  const snap = await db.doc(`tenants/${tenantId}/customers/${customerId}`).get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  return { id: snap.id, name: data.name as string, phone: data.phone as string, active: data.active as boolean };
}

// A query made only of digits searches by exact phone; anything else searches by name prefix.
// Inactive customers are filtered in memory to avoid composite indexes.
export async function searchCustomers(db: Firestore, tenantId: string, query: string): Promise<CustomerSummary[]> {
  const q = query.trim();
  if (q === "") return [];

  const collection = db.collection(`tenants/${tenantId}/customers`);
  const digits = normalizePhone(q);
  const isPhone = /^\d+$/.test(q.replace(/[\s-]/g, "")) && digits.length >= 6;
  const snap = isPhone
    ? await collection.where("phone", "==", digits).get()
    : await collection
        .where("nameLower", ">=", q.toLowerCase())
        .where("nameLower", "<", `${q.toLowerCase()}`)
        .limit(50)
        .get();

  return snap.docs
    .map((doc) => {
      const data = doc.data();
      return { id: doc.id, name: data.name as string, phone: data.phone as string, active: data.active as boolean };
    })
    .filter((customer) => customer.active);
}

export async function customerExists(db: Firestore, tenantId: string, customerId: string): Promise<boolean> {
  return (await db.doc(`tenants/${tenantId}/customers/${customerId}`).get()).exists;
}

export function assertCustomerValid(input: Partial<CustomerInput>): void {
  if (input.name !== undefined && input.name.trim() === "") throw new ApiError(400, "VALIDATION", "name is required");
  if (input.phone !== undefined && normalizePhone(input.phone).length < 6) {
    throw new ApiError(400, "VALIDATION", "phone must have at least 6 digits");
  }
}
