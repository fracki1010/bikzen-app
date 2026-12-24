import type { DocumentData, Firestore } from "firebase-admin/firestore";
import { roundQuantity } from "@bikzen/shared";
import { ApiError } from "../errors.js";
import { requireOpenCashSession } from "./cashRepository.js";
import type { Actor } from "./cashTimeline.js";
import { DEFAULT_CUSTOMER_ID, ensureDefaultCustomer } from "./customerRepository.js";
import { accountCentsOf, partsOf, type PaymentPart, paymentFields, resolvePaymentParts } from "./paymentParts.js";
import { markDebtChargeInTx, owedCentsInTx } from "./customerAccountRepository.js";

export const PAYMENT_METHODS = ["cash", "transfer", "mercadopago", "check", "other", "account", "card"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type SaleStatus = "confirmed" | "cancelled";

// Sales stored before the status field existed are confirmed.
export function saleStatusOf(sale: Record<string, unknown>): SaleStatus {
  return sale.status === "cancelled" ? "cancelled" : "confirmed";
}

export interface SupplyLineInput {
  supplyId: string;
  quantity: number;
}

// A service sold at the counter. The bike is optional and feeds its history.
export interface ServiceLineInput {
  kind: "service";
  description: string;
  unitPriceCents: number;
  bikeId?: string;
  // Spent doing the service: they leave the stock but are not charged on top of its price.
  supplies?: SupplyLineInput[];
}

export type SaleLineInput = SupplyLineInput | ServiceLineInput;

export function isServiceLine(line: SaleLineInput): line is ServiceLineInput {
  return "kind" in line && line.kind === "service";
}

export interface SaleInput {
  lines: SaleLineInput[];
  // Either one method for the whole sale, or parts that add up to the total.
  paymentMethod?: string;
  payments?: PaymentPart[];
  // Required (and validated) when any part is "account".
  customerId?: string;
  // Part of the payment that settles the customer's open debts (T6). Charged in the same transaction as the sale.
  debtPaymentCents?: number;
}

// Splits the payment parts between the debt and the sale: the debt takes the first money, the sale the rest.
// Pure, so the rule is tested without Firestore.
export function splitDebtParts(
  parts: PaymentPart[],
  debtCents: number,
): { debtParts: PaymentPart[]; saleParts: PaymentPart[] } {
  let left = debtCents;
  const debtParts: PaymentPart[] = [];
  const saleParts: PaymentPart[] = [];
  for (const part of parts) {
    const toDebt = Math.min(part.amountCents, left);
    left -= toDebt;
    if (toDebt > 0) debtParts.push({ method: part.method, amountCents: toDebt });
    const rest = part.amountCents - toDebt;
    if (rest > 0) saleParts.push({ method: part.method, amountCents: rest });
  }
  return { debtParts, saleParts };
}

// Records a counter sale: every line must have a sale price and enough stock, or nothing is recorded.
// Stock goes down and a "sale" movement is written in the same transaction.
export async function recordSale(
  db: Firestore,
  tenantId: string,
  input: SaleInput,
  createdBy: Actor,
): Promise<{ id: string; totalCents: number }> {
  const supplyLines = input.lines.filter((line): line is SupplyLineInput => !isServiceLine(line));
  const serviceLines = input.lines.filter(isServiceLine);
  const supplyIds = supplyLines.map((line) => line.supplyId);
  if (new Set(supplyIds).size !== supplyIds.length) {
    throw new ApiError(400, "VALIDATION", "a supply can appear only once per sale");
  }
  for (const line of serviceLines) {
    if (!Number.isInteger(line.unitPriceCents) || line.unitPriceCents <= 0) {
      throw new ApiError(400, "VALIDATION", "a service needs a positive price");
    }
  }

  // Stock taken by each supply: what is sold plus what the services spent.
  const usedBySupply = new Map<string, number>();
  for (const { supplyId, quantity } of serviceLines.flatMap((line) => line.supplies ?? [])) {
    usedBySupply.set(supplyId, roundQuantity((usedBySupply.get(supplyId) ?? 0) + quantity));
  }
  const takenBySupply = new Map(usedBySupply);
  for (const { supplyId, quantity } of supplyLines) {
    takenBySupply.set(supplyId, roundQuantity((takenBySupply.get(supplyId) ?? 0) + quantity));
  }

  const usesAccount = input.payments
    ? input.payments.some((part) => part.method === "account")
    : input.paymentMethod === "account";
  // Debt payments need a customer and cannot be mixed with a new account debt in the same charge.
  const debtCents = input.debtPaymentCents ?? 0;
  if (debtCents > 0) {
    if (!input.customerId) throw new ApiError(400, "VALIDATION", "customerId is required to pay debts");
    if (usesAccount) throw new ApiError(400, "VALIDATION", "A debt payment cannot be mixed with an account part");
  }
  if (usesAccount && input.customerId === DEFAULT_CUSTOMER_ID) {
    await ensureDefaultCustomer(db, tenantId);
  }

  const saleRef = db.collection(`tenants/${tenantId}/sales`).doc();
  const createdAt = new Date().toISOString();

  const totalCents = await db.runTransaction(async (tx) => {
    // Sales belong to the open cash session, so none can happen while the drawer is closed.
    const cashSessionId = await requireOpenCashSession(tx, db, tenantId);

    // Read every supply and bike first: Firestore transactions require all reads before writes.
    const snaps = await Promise.all(
      [...takenBySupply.keys()].map((id) => tx.get(db.doc(`tenants/${tenantId}/supplies/${id}`))),
    );
    const snapById = new Map(snaps.map((snap) => [snap.id, snap]));
    // A service can only be done on a bike of the customer the sale is for (R8).
    for (const line of serviceLines) {
      if (!line.bikeId) continue;
      const bike = await tx.get(db.doc(`tenants/${tenantId}/bikes/${line.bikeId}`));
      if (!bike.exists) throw new ApiError(404, "NOT_FOUND", "Bike not found");
      if (bike.data()?.customerId !== input.customerId) {
        throw new ApiError(400, "VALIDATION", "The bike does not belong to the sale's customer");
      }
    }

    for (const snap of snaps) {
      if (!snap.exists) throw new ApiError(404, "NOT_FOUND", `Supply ${snap.id} not found`);
    }
    const saleLines = supplyLines.map((line) => {
      const data = snapById.get(line.supplyId)!.data() ?? {};
      const salePriceCents = data.salePriceCents as number | null | undefined;
      if (salePriceCents === null || salePriceCents === undefined) {
        throw new ApiError(400, "VALIDATION", `${data.name} has no sale price`);
      }
      return {
        kind: "supply" as const,
        supplyId: line.supplyId,
        name: data.name as string,
        quantity: line.quantity,
        unitPriceCents: salePriceCents,
        lineTotalCents: Math.round(salePriceCents * line.quantity),
      };
    });
    const stockUpdates = snaps.map((snap) => {
      const newStock = roundQuantity((snap.data()?.stockQuantity as number) - takenBySupply.get(snap.id)!);
      if (newStock < 0) throw new ApiError(409, "INSUFFICIENT_STOCK", `Not enough stock of ${snap.data()?.name}`);
      return { ref: snap.ref, newStock };
    });

    const storedServiceLines = serviceLines.map((line) => ({
      kind: "service" as const,
      description: line.description,
      unitPriceCents: line.unitPriceCents,
      quantity: 1,
      lineTotalCents: line.unitPriceCents,
      bikeId: line.bikeId ?? null,
    }));
    const total =
      saleLines.reduce((sum, line) => sum + line.lineTotalCents, 0) +
      storedServiceLines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    const allParts = resolvePaymentParts(PAYMENT_METHODS, total + debtCents, input.paymentMethod, input.payments);
    const { debtParts, saleParts } = splitDebtParts(allParts, debtCents);
    const fields = paymentFields(saleParts);

    // Inside the transaction: the owed amount is read with the lock, so a concurrent debt charge is seen here.
    if (debtCents > 0) {
      const customerId = input.customerId as string;
      const owed = await owedCentsInTx(tx, db, tenantId, customerId);
      if (debtCents > owed) throw new ApiError(400, "DEBT_ALREADY_PAID", "The payment is more than the customer owes");
      markDebtChargeInTx(tx, db, tenantId, customerId, createdAt);
    }

    if (fields.accountCents > 0) {
      if (!input.customerId) throw new ApiError(400, "VALIDATION", "customerId is required when part of the payment is account");
      const customer = await tx.get(db.doc(`tenants/${tenantId}/customers/${input.customerId}`));
      if (!customer.exists || customer.data()?.active !== true) {
        throw new ApiError(404, "NOT_FOUND", "Customer not found");
      }
    }

    stockUpdates.forEach(({ ref, newStock }) => tx.update(ref, { stockQuantity: newStock }));
    usedBySupply.forEach((quantity, supplyId) => {
      tx.set(db.collection(`tenants/${tenantId}/supplyMovements`).doc(), {
        supplyId,
        type: "consumption",
        quantity: -quantity,
        saleId: saleRef.id,
        createdAt,
        tenantId,
      });
    });
    saleLines.forEach((line) => {
      tx.set(db.collection(`tenants/${tenantId}/supplyMovements`).doc(), {
        supplyId: line.supplyId,
        type: "sale",
        quantity: line.quantity,
        saleId: saleRef.id,
        createdAt,
        tenantId,
      });
    });

    // Debt payments: one customer payment per part, in the open session, so they count in the drawer.
    debtParts.forEach((part) => {
      tx.set(db.collection(`tenants/${tenantId}/customerPayments`).doc(), {
        customerId: input.customerId as string,
        amountCents: part.amountCents,
        method: part.method,
        cashSessionId,
        createdAt,
        createdBy,
        origin: "counter",
        tenantId,
      });
    });

    tx.set(saleRef, {
      ...fields,
      status: "confirmed" satisfies SaleStatus,
      // Top-level copy of the bikes used by service lines, so the bike history can query it.
      serviceBikeIds: [...new Set(serviceLines.flatMap((line) => (line.bikeId ? [line.bikeId] : [])))],
      lines: [...saleLines, ...storedServiceLines],
      customerId: fields.accountCents > 0 ? (input.customerId ?? null) : null,
      totalCents: total,
      cashSessionId,
      createdAt,
      createdBy,
      tenantId,
    });
    return total;
  });

  return { id: saleRef.id, totalCents };
}

export const JOB_CHARGE_METHODS = ["cash", "transfer", "mercadopago", "account"] as const;
export type JobChargeMethod = (typeof JOB_CHARGE_METHODS)[number];

export interface JobChargeInput {
  paymentMethod?: string;
  payments?: PaymentPart[];
}

// Charges a whole job at its total, once. It is stored as a sale with no lines (the stock went down when the job
// was registered), so cash, payment-method totals and customer balances count it like any other sale.
// Any "account" part adds to the bike owner's balance.
export async function chargeJob(
  db: Firestore,
  tenantId: string,
  jobId: string,
  input: JobChargeInput,
  createdBy: Actor,
): Promise<{ id: string; totalCents: number }> {
  const jobRef = db.doc(`tenants/${tenantId}/jobs/${jobId}`);
  const saleRef = db.collection(`tenants/${tenantId}/sales`).doc();
  const createdAt = new Date().toISOString();

  const totalCents = await db.runTransaction(async (tx) => {
    const cashSessionId = await requireOpenCashSession(tx, db, tenantId);
    const job = await tx.get(jobRef);
    if (!job.exists) throw new ApiError(404, "NOT_FOUND", "Job not found");
    if (job.data()?.chargedSaleId) throw new ApiError(409, "DUPLICATE", "This job is already charged");

    const total = job.data()?.totalSaleCents as number;
    const fields = paymentFields(resolvePaymentParts(JOB_CHARGE_METHODS, total, input.paymentMethod, input.payments));

    const bike = await tx.get(db.doc(`tenants/${tenantId}/bikes/${job.data()?.bikeId as string}`));
    const customerId = (bike.data()?.customerId as string | undefined) ?? null;
    if (fields.accountCents > 0) {
      const customer = customerId ? await tx.get(db.doc(`tenants/${tenantId}/customers/${customerId}`)) : null;
      if (!customer?.exists || customer.data()?.active !== true) {
        throw new ApiError(404, "NOT_FOUND", "Customer not found");
      }
    }

    tx.set(saleRef, {
      ...fields,
      status: "confirmed" satisfies SaleStatus,
      lines: [],
      jobId,
      customerId: fields.accountCents > 0 ? customerId : null,
      totalCents: total,
      cashSessionId,
      createdAt,
      createdBy,
      tenantId,
    });
    tx.update(jobRef, { chargedSaleId: saleRef.id });
    return total;
  });

  return { id: saleRef.id, totalCents };
}

// Cancels a sale of the open cash session, in one transaction. The sale stays stored and counted, marked as cancelled;
// its cash leaves the drawer as an "out" adjustment, so the expected cash drops exactly once.
// A cancelled job charge leaves the job ready to be charged again. Its stock is not touched: it went down with the job.
export async function cancelSale(
  db: Firestore,
  tenantId: string,
  saleId: string,
  reason: string,
  cancelledBy: Actor,
): Promise<void> {
  const saleRef = db.doc(`tenants/${tenantId}/sales/${saleId}`);
  const movements = db.collection(`tenants/${tenantId}/supplyMovements`);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(saleRef);
    if (!snap.exists) throw new ApiError(404, "NOT_FOUND", "Sale not found");
    const sale = snap.data() ?? {};
    if (saleStatusOf(sale) === "cancelled") throw new ApiError(409, "ALREADY_CANCELLED", "This sale is already cancelled");
    const cashSessionId = await requireOpenCashSession(tx, db, tenantId);
    if (sale.cashSessionId !== cashSessionId) {
      throw new ApiError(409, "CASH_CLOSED", "Only sales of the open cash session can be cancelled");
    }

    // The stock that comes back is what the sale's own movements took, not what the lines or the supply say today.
    // Added up by supply: one can be both sold and spent in the same sale. Consumption is stored negative.
    const taken = new Map<string, number>();
    for (const doc of (await tx.get(movements.where("saleId", "==", saleId))).docs) {
      const { supplyId, quantity } = doc.data() as SupplyLineInput;
      taken.set(supplyId, roundQuantity((taken.get(supplyId) ?? 0) + Math.abs(quantity)));
    }
    const supplies = await Promise.all([...taken.keys()].map((id) => tx.get(db.doc(`tenants/${tenantId}/supplies/${id}`))));

    const accountCents = accountCentsOf(sale);
    const customerId = sale.customerId as string | null;
    const cancelledAt = new Date().toISOString();
    if (accountCents > 0 && customerId) {
      // Payments are not tied to a sale: without this check the customer would end up with money in their favor.
      const owed = await owedCentsInTx(tx, db, tenantId, customerId);
      if (owed < accountCents) {
        throw new ApiError(409, "DEBT_ALREADY_PAID", "The customer already paid part of this sale");
      }
      markDebtChargeInTx(tx, db, tenantId, customerId, cancelledAt);
    }

    supplies.forEach((supply) => {
      const quantity = taken.get(supply.id)!;
      if (!supply.exists) return;
      tx.update(supply.ref, { stockQuantity: roundQuantity((supply.data()?.stockQuantity as number) + quantity) });
      tx.set(movements.doc(), {
        supplyId: supply.id,
        type: "sale_cancelled",
        quantity,
        cancelledSaleId: saleId,
        createdAt: cancelledAt,
        tenantId,
      });
    });

    const jobId = sale.jobId as string | undefined;
    const cashCents = partsOf(sale).find((part) => part.method === "cash")?.amountCents ?? 0;
    if (cashCents > 0) {
      tx.set(db.collection(`tenants/${tenantId}/cashMovements`).doc(), {
        type: "adjustment",
        direction: "out",
        amountCents: cashCents,
        reason,
        saleId,
        ...(jobId ? { jobId } : {}),
        cashSessionId,
        status: "assigned",
        createdAt: cancelledAt,
        createdBy: cancelledBy,
        tenantId,
      });
    }

    tx.update(saleRef, { status: "cancelled" satisfies SaleStatus, cancelReason: reason, cancelledAt, cancelledBy });
    if (jobId) tx.update(db.doc(`tenants/${tenantId}/jobs/${jobId}`), { chargedSaleId: null });
  });
}

export interface SaleListItem {
  id: string;
  createdAt: string;
  status: SaleStatus;
  totalCents: number;
  payments: PaymentPart[];
  isJob: boolean;
  lines: { name: string; quantity: number; unitPriceCents: number; totalCents: number }[];
}

// A job charge is stored without lines: they come from the job, with its discount or surcharge as one more line.
function jobSaleLines(job: DocumentData): SaleListItem["lines"] {
  const single = (name: string, cents: number) => ({ name, quantity: 1, unitPriceCents: cents, totalCents: cents });
  const lines = ((job.lines ?? []) as { name: string; salePriceCents: number }[]).map((line) =>
    single(line.name, line.salePriceCents),
  );
  const adjustment = (job.adjustmentCents ?? 0) as number;
  if (adjustment !== 0) lines.push(single((job.adjustmentReason as string | null) ?? "Ajuste", adjustment));
  return lines;
}

// Every sale of the period, newest first: counter sales and job charges. Debt payments are not sales.
export async function listSales(db: Firestore, tenantId: string, fromIso: string, toIso: string): Promise<SaleListItem[]> {
  const snap = await db
    .collection(`tenants/${tenantId}/sales`)
    .where("createdAt", ">=", fromIso)
    .where("createdAt", "<=", toIso)
    .orderBy("createdAt", "desc")
    .get();
  const jobIds = [...new Set(snap.docs.flatMap((doc) => (doc.data().jobId as string | undefined) ?? []))];
  const jobs = jobIds.length > 0 ? await db.getAll(...jobIds.map((id) => db.doc(`tenants/${tenantId}/jobs/${id}`))) : [];
  const jobLines = new Map(jobs.map((job) => [job.id, jobSaleLines(job.data() ?? {})]));

  return snap.docs.map((doc) => {
    const sale = doc.data();
    const jobId = sale.jobId as string | undefined;
    return {
      id: doc.id,
      createdAt: sale.createdAt as string,
      status: saleStatusOf(sale),
      totalCents: sale.totalCents as number,
      payments: partsOf(sale),
      isJob: jobId !== undefined,
      lines: jobId
        ? (jobLines.get(jobId) ?? [])
        : ((sale.lines ?? []) as DocumentData[]).map((line) => ({
            name: (line.name ?? line.description ?? "") as string,
            quantity: line.quantity as number,
            unitPriceCents: line.unitPriceCents as number,
            totalCents: line.lineTotalCents as number,
          })),
    };
  });
}
