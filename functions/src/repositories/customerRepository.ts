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

// Every company has one generic customer for account sales without a named client.
// The id is fixed, so creating it is idempotent and existing companies need no migration.
export const DEFAULT_CUSTOMER_ID = "consumidor-final";
const DEFAULT_CUSTOMER_NAME = "Consumidor final";
const FIRESTORE_ALREADY_EXISTS = 6;

export async function ensureDefaultCustomer(db: Firestore, tenantId: string): Promise<void> {
  try {
    await db.doc(`tenants/${tenantId}/customers/${DEFAULT_CUSTOMER_ID}`).create({
      name: DEFAULT_CUSTOMER_NAME,
      nameLower: DEFAULT_CUSTOMER_NAME.toLowerCase(),
      phone: "",
      active: true,
      tenantId,
      isDefault: true,
    });
  } catch (error) {
    if ((error as { code?: number }).code !== FIRESTORE_ALREADY_EXISTS) throw error;
  }
}

// One active customer per phone: a second record with the same number is almost always a duplicate.
async function assertPhoneAvailable(db: Firestore, tenantId: string, phone: string, exceptId?: string): Promise<void> {
  const snap = await db
    .collection(`tenants/${tenantId}/customers`)
    .where("phone", "==", normalizePhone(phone))
    .where("active", "==", true)
    .limit(2)
    .get();
  if (snap.docs.some((doc) => doc.id !== exceptId)) {
    throw new ApiError(409, "DUPLICATE", "An active customer already has this phone");
  }
}

export async function createCustomer(db: Firestore, tenantId: string, input: CustomerInput): Promise<string> {
  await assertPhoneAvailable(db, tenantId, input.phone);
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
  if (snap.get("isDefault") === true) {
    throw new ApiError(400, "VALIDATION", "Consumidor final cannot be edited or deactivated");
  }
  const willBeActive = patch.active ?? (snap.get("active") as boolean);
  if (willBeActive && (patch.phone !== undefined || patch.active === true)) {
    await assertPhoneAvailable(db, tenantId, patch.phone ?? (snap.get("phone") as string), customerId);
  }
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

// Matches any part of the name, and the phone digits when the query contains at least three digits.
// shortcut: reads the whole tenant customer list per search; add an indexed search field when it grows large.
export async function searchCustomers(db: Firestore, tenantId: string, query: string): Promise<CustomerSummary[]> {
  const q = query.trim().toLowerCase();
  const digits = normalizePhone(q);
  await ensureDefaultCustomer(db, tenantId);
  const snap = await db.collection(`tenants/${tenantId}/customers`).get();

  return snap.docs
    .map((doc) => {
      const data = doc.data();
      return { id: doc.id, name: data.name as string, phone: data.phone as string, active: data.active as boolean };
    })
    .filter(
      (customer) =>
        customer.active &&
        (q === "" ||
          customer.name.toLowerCase().includes(q) ||
          (digits.length >= 3 && customer.phone.includes(digits))),
    )
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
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
