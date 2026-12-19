import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import { requireOpenCashSession } from "./cashRepository.js";
import { accountCentsOf, MIXED, type PaymentPart } from "./paymentParts.js";

export const PAYMENT_METHODS = ["cash", "transfer", "mercadopago"] as const;
export type CustomerPaymentMethod = (typeof PAYMENT_METHODS)[number];

const RECENT = 20;

// Every collection goes through the drawer: a debt payment, whatever its method, belongs to the open session.
// Only cash among them changes the expected cash. A split payment writes one document per method.
export async function recordCustomerPayments(
  db: Firestore,
  tenantId: string,
  customerId: string,
  parts: PaymentPart[],
): Promise<string[]> {
  const refs = parts.map(() => db.collection(`tenants/${tenantId}/customerPayments`).doc());
  await db.runTransaction(async (tx) => {
    const customer = await tx.get(db.doc(`tenants/${tenantId}/customers/${customerId}`));
    if (!customer.exists || customer.data()?.active !== true) throw new ApiError(404, "NOT_FOUND", "Customer not found");
    const cashSessionId = await requireOpenCashSession(tx, db, tenantId);
    const createdAt = new Date().toISOString();
    parts.forEach(({ method, amountCents }, index) => {
      tx.set(refs[index]!, { customerId, amountCents, method, cashSessionId, createdAt, tenantId });
    });
  });
  return refs.map((ref) => ref.id);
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
      .where("paymentMethod", "in", ["account", MIXED])
      .get(),
    db.collection(`tenants/${tenantId}/customerPayments`).where("customerId", "==", customerId).get(),
  ]);
  const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);
  const sales = salesSnap.docs
    .map((doc) => ({ id: doc.id, totalCents: accountCentsOf(doc.data()), createdAt: doc.data().createdAt as string }))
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

// Every active customer who owes money, biggest debt first.
// shortcut: reads all account sales and payments of the tenant in memory, revisit past a few thousand movements (then keep a stored per-customer balance).
export async function listCustomerBalances(db: Firestore, tenantId: string) {
  const [salesSnap, paymentsSnap] = await Promise.all([
    db.collection(`tenants/${tenantId}/sales`).where("paymentMethod", "in", ["account", MIXED]).get(),
    db.collection(`tenants/${tenantId}/customerPayments`).get(),
  ]);
  const balances = new Map<string, number>();
  const add = (customerId: unknown, cents: number) => {
    if (typeof customerId === "string") balances.set(customerId, (balances.get(customerId) ?? 0) + cents);
  };
  salesSnap.docs.forEach((doc) => add(doc.data().customerId, accountCentsOf(doc.data())));
  paymentsSnap.docs.forEach((doc) => add(doc.data().customerId, -(doc.data().amountCents as number)));
  const debtors = [...balances].filter(([, cents]) => cents > 0);
  if (debtors.length === 0) return [];
  const customers = await db.getAll(...debtors.map(([id]) => db.doc(`tenants/${tenantId}/customers/${id}`)));
  return customers
    .filter((doc) => doc.exists && doc.data()?.active === true)
    .map((doc) => ({
      id: doc.id,
      name: doc.data()!.name as string,
      phone: doc.data()!.phone as string,
      balanceCents: balances.get(doc.id)!,
    }))
    .sort((a, b) => b.balanceCents - a.balanceCents);
}
