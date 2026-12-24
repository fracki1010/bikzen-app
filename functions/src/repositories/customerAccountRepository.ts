import type { Firestore, Transaction } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import { requireOpenCashSession } from "./cashRepository.js";
import type { Actor, CashOrigin } from "./cashTimeline.js";
import { accountCentsOf, MIXED, type PaymentPart } from "./paymentParts.js";

// What the customer owes right now, read inside a transaction. Reading the customer document is what makes
// two debt charges of the same customer conflict: the loser is retried and then sees the winner's payment.
export async function owedCentsInTx(tx: Transaction, db: Firestore, tenantId: string, customerId: string): Promise<number> {
  const customerRef = db.doc(`tenants/${tenantId}/customers/${customerId}`);
  const customer = await tx.get(customerRef);
  if (!customer.exists) throw new ApiError(404, "NOT_FOUND", "Customer not found");
  const [salesSnap, paymentsSnap] = await Promise.all([
    tx.get(
      db
        .collection(`tenants/${tenantId}/sales`)
        .where("customerId", "==", customerId)
        .where("paymentMethod", "in", ["account", MIXED]),
    ),
    tx.get(db.collection(`tenants/${tenantId}/customerPayments`).where("customerId", "==", customerId)),
  ]);
  const onAccount = salesSnap.docs.reduce((sum, doc) => sum + accountCentsOf(doc.data()), 0);
  const paid = paymentsSnap.docs.reduce((sum, doc) => sum + (doc.data().amountCents as number), 0);
  return onAccount - paid;
}

// Marks the customer as just charged, so a concurrent debt charge of the same customer conflicts with this one.
export function markDebtChargeInTx(tx: Transaction, db: Firestore, tenantId: string, customerId: string, at: string) {
  tx.update(db.doc(`tenants/${tenantId}/customers/${customerId}`), { lastDebtChargeAt: at });
}

export const PAYMENT_METHODS = ["cash", "transfer", "mercadopago", "check", "other"] as const;
export type CustomerPaymentMethod = (typeof PAYMENT_METHODS)[number];

const RECENT = 20;

// Every collection goes through the drawer: a debt payment, whatever its method, belongs to the open session.
// Only cash among them changes the expected cash. A split payment writes one document per method.
export async function recordCustomerPayments(
  db: Firestore,
  tenantId: string,
  customerId: string,
  parts: PaymentPart[],
  createdBy: Actor,
  origin: CashOrigin | null = null,
): Promise<string[]> {
  const refs = parts.map(() => db.collection(`tenants/${tenantId}/customerPayments`).doc());
  await db.runTransaction(async (tx) => {
    const customer = await tx.get(db.doc(`tenants/${tenantId}/customers/${customerId}`));
    if (!customer.exists || customer.data()?.active !== true) throw new ApiError(404, "NOT_FOUND", "Customer not found");
    const cashSessionId = await requireOpenCashSession(tx, db, tenantId);
    const createdAt = new Date().toISOString();
    // Read with the lock, so a concurrent charge of the same debt is seen here.
    const owed = await owedCentsInTx(tx, db, tenantId, customerId);
    if (parts.reduce((sum, part) => sum + part.amountCents, 0) > owed) {
      throw new ApiError(409, "DEBT_ALREADY_PAID", "The payment is more than the customer owes");
    }
    markDebtChargeInTx(tx, db, tenantId, customerId, createdAt);
    parts.forEach(({ method, amountCents }, index) => {
      tx.set(refs[index]!, { customerId, amountCents, method, cashSessionId, createdAt, createdBy, origin, tenantId });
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
    .filter((doc) => doc.data().status !== "cancelled")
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

export interface OpenDebt {
  saleId: string;
  createdAt: string;
  amountCents: number;
  pendingCents: number;
}

// Payments are not tied to a sale, so they settle the oldest debts first (FIFO).
// Pure: the pending amount of each debt is derived on read, never stored.
export function allocateDebts(
  sales: { id: string; createdAt: string; amountCents: number }[],
  paidCents: number,
): OpenDebt[] {
  let remaining = Math.max(paidCents, 0);
  return [...sales]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((sale) => {
      const settled = Math.min(sale.amountCents, remaining);
      remaining -= settled;
      const pendingCents = sale.amountCents - settled;
      return pendingCents > 0
        ? [{ saleId: sale.id, createdAt: sale.createdAt, amountCents: sale.amountCents, pendingCents }]
        : [];
    });
}

// The open debts of a customer, oldest first, each with what its sale was for and its bike when it is a workshop job.
export async function listOpenDebts(db: Firestore, tenantId: string, customerId: string) {
  const [salesSnap, paymentsSnap] = await Promise.all([
    db
      .collection(`tenants/${tenantId}/sales`)
      .where("customerId", "==", customerId)
      .where("paymentMethod", "in", ["account", MIXED])
      .get(),
    db.collection(`tenants/${tenantId}/customerPayments`).where("customerId", "==", customerId).get(),
  ]);
  const paidCents = paymentsSnap.docs.reduce((sum, doc) => sum + (doc.data().amountCents as number), 0);
  const salesById = new Map(salesSnap.docs.map((doc) => [doc.id, doc.data()]));
  const debts = allocateDebts(
    salesSnap.docs.map((doc) => ({
      id: doc.id,
      createdAt: doc.data().createdAt as string,
      amountCents: accountCentsOf(doc.data()),
    })),
    paidCents,
  );

  return Promise.all(
    debts.map(async (debt) => {
      const sale = salesById.get(debt.saleId) ?? {};
      const jobId = sale.jobId as string | undefined;
      if (!jobId) {
        const names = ((sale.lines ?? []) as { name?: string; description?: string }[])
          .map((line) => line.name ?? line.description ?? "")
          .filter(Boolean);
        return { ...debt, description: names.join(", ") || "Venta a cuenta", bike: null };
      }
      const job = (await db.doc(`tenants/${tenantId}/jobs/${jobId}`).get()).data() ?? {};
      const bikeId = job.bikeId as string | undefined;
      const bike = bikeId ? (await db.doc(`tenants/${tenantId}/bikes/${bikeId}`).get()).data() : undefined;
      const jobNames = ((job.lines ?? []) as { name?: string }[]).map((line) => line.name ?? "").filter(Boolean);
      return {
        ...debt,
        description: jobNames.join(", ") || "Trabajo de taller",
        bike: bike ? `${bike.brand ?? ""} ${bike.model ?? ""}`.trim() || null : null,
      };
    }),
  );
}
