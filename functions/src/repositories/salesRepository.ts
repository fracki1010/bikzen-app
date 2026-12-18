import type { Firestore } from "firebase-admin/firestore";
import { roundQuantity } from "@bikzen/shared";
import { ApiError } from "../errors.js";
import { requireOpenCashSession } from "./cashRepository.js";
import { DEFAULT_CUSTOMER_ID, ensureDefaultCustomer } from "./customerRepository.js";
import { type PaymentPart, paymentFields, resolvePaymentParts } from "./paymentParts.js";

export const PAYMENT_METHODS = ["cash", "transfer", "mercadopago", "account", "card"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface SaleLineInput {
  supplyId: string;
  quantity: number;
}

export interface SaleInput {
  lines: SaleLineInput[];
  // Either one method for the whole sale, or parts that add up to the total.
  paymentMethod?: string;
  payments?: PaymentPart[];
  // Required (and validated) when any part is "account".
  customerId?: string;
}

// Records a counter sale: every line must have a sale price and enough stock, or nothing is recorded.
// Stock goes down and a "sale" movement is written in the same transaction.
export async function recordSale(db: Firestore, tenantId: string, input: SaleInput): Promise<{ id: string; totalCents: number }> {
  const supplyIds = input.lines.map((line) => line.supplyId);
  if (new Set(supplyIds).size !== supplyIds.length) {
    throw new ApiError(400, "VALIDATION", "a supply can appear only once per sale");
  }

  const usesAccount = input.payments
    ? input.payments.some((part) => part.method === "account")
    : input.paymentMethod === "account";
  if (usesAccount && input.customerId === DEFAULT_CUSTOMER_ID) {
    await ensureDefaultCustomer(db, tenantId);
  }

  const saleRef = db.collection(`tenants/${tenantId}/sales`).doc();
  const createdAt = new Date().toISOString();

  const totalCents = await db.runTransaction(async (tx) => {
    // Sales belong to the open cash session, so none can happen while the drawer is closed.
    const cashSessionId = await requireOpenCashSession(tx, db, tenantId);

    // Read every supply first: Firestore transactions require all reads before writes.
    const reads = await Promise.all(
      input.lines.map(async (line) => ({
        line,
        snap: await tx.get(db.doc(`tenants/${tenantId}/supplies/${line.supplyId}`)),
      })),
    );

    const saleLines = reads.map(({ line, snap }) => {
      if (!snap.exists) throw new ApiError(404, "NOT_FOUND", `Supply ${line.supplyId} not found`);
      const data = snap.data() ?? {};
      const salePriceCents = data.salePriceCents as number | null | undefined;
      if (salePriceCents === null || salePriceCents === undefined) {
        throw new ApiError(400, "VALIDATION", `${data.name} has no sale price`);
      }
      const stock = data.stockQuantity as number;
      if (stock < line.quantity) {
        throw new ApiError(409, "INSUFFICIENT_STOCK", `Not enough stock of ${data.name}`);
      }
      return {
        ref: snap.ref,
        supplyId: line.supplyId,
        name: data.name as string,
        quantity: line.quantity,
        unitPriceCents: salePriceCents,
        lineTotalCents: Math.round(salePriceCents * line.quantity),
        newStock: roundQuantity(stock - line.quantity),
      };
    });

    const total = saleLines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    const fields = paymentFields(resolvePaymentParts(PAYMENT_METHODS, total, input.paymentMethod, input.payments));

    if (fields.accountCents > 0) {
      if (!input.customerId) throw new ApiError(400, "VALIDATION", "customerId is required when part of the payment is account");
      const customer = await tx.get(db.doc(`tenants/${tenantId}/customers/${input.customerId}`));
      if (!customer.exists || customer.data()?.active !== true) {
        throw new ApiError(404, "NOT_FOUND", "Customer not found");
      }
    }

    saleLines.forEach((line) => {
      tx.update(line.ref, { stockQuantity: line.newStock });
      tx.set(db.collection(`tenants/${tenantId}/supplyMovements`).doc(), {
        supplyId: line.supplyId,
        type: "sale",
        quantity: line.quantity,
        saleId: saleRef.id,
        createdAt,
        tenantId,
      });
    });

    tx.set(saleRef, {
      ...fields,
      lines: saleLines.map(({ ref: _ref, newStock: _newStock, ...line }) => line),
      customerId: fields.accountCents > 0 ? (input.customerId ?? null) : null,
      totalCents: total,
      cashSessionId,
      createdAt,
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
      lines: [],
      jobId,
      customerId: fields.accountCents > 0 ? customerId : null,
      totalCents: total,
      cashSessionId,
      createdAt,
      tenantId,
    });
    tx.update(jobRef, { chargedSaleId: saleRef.id });
    return total;
  });

  return { id: saleRef.id, totalCents };
}
