import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import { requireOpenCashSession } from "./cashRepository.js";

export const PAYMENT_METHODS = ["cash", "transfer", "mercadopago"] as const;
export type CustomerPaymentMethod = (typeof PAYMENT_METHODS)[number];

const RECENT = 20;

// Records a payment against a customer's account. Cash enters the drawer, so it needs an open session.
export async function recordCustomerPayment(
  db: Firestore,
  tenantId: string,
  customerId: string,
  amountCents: number,
  method: CustomerPaymentMethod,
): Promise<string> {
  const ref = db.collection(`tenants/${tenantId}/customerPayments`).doc();
  await db.runTransaction(async (tx) => {
    const customer = await tx.get(db.doc(`tenants/${tenantId}/customers/${customerId}`));
    if (!customer.exists || customer.data()?.active !== true) throw new ApiError(404, "NOT_FOUND", "Customer not found");
    const cashSessionId = method === "cash" ? await requireOpenCashSession(tx, db, tenantId) : null;
    tx.set(ref, { customerId, amountCents, method, cashSessionId, createdAt: new Date().toISOString(), tenantId });
  });
  return ref.id;
}

// Balance owed = account sales − payments, computed on every read (never stored on the customer).
// shortcut: sums all documents of the customer, revisit if one customer has thousands of movements.
export async function getCustomerBalance(db: Firestore, tenantId: string, customerId: string) {
  const customer = await db.doc(`tenants/${tenantId}/customers/${customerId}`).get();
  if (!customer.exists) throw new ApiError(404, "NOT_FOUND", "Customer not found");
  const [salesSnap, paymentsSnap] = await Promise.all([
    db
      .collection(`tenants/${tenantId}/sales`)
      .where("customerId", "==", customerId)
      .where("paymentMethod", "==", "account")
      .get(),
    db.collection(`tenants/${tenantId}/customerPayments`).where("customerId", "==", customerId).get(),
  ]);
  const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);
  const sales = salesSnap.docs
    .map((doc) => ({ id: doc.id, totalCents: doc.data().totalCents as number, createdAt: doc.data().createdAt as string }))
    .sort(newestFirst);
  const payments = paymentsSnap.docs
    .map((doc) => ({
      id: doc.id,
      amountCents: doc.data().amountCents as number,
      method: doc.data().method as string,
      createdAt: doc.data().createdAt as string,
    }))
    .sort(newestFirst);
  const sum = (rows: { totalCents?: number; amountCents?: number }[]) =>
    rows.reduce((total, row) => total + (row.totalCents ?? row.amountCents ?? 0), 0);
  return {
    balanceCents: sum(sales) - sum(payments),
    recentSales: sales.slice(0, RECENT),
    recentPayments: payments.slice(0, RECENT),
  };
}
