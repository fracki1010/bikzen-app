import type { DocumentData } from "firebase-admin/firestore";
import { partsOf } from "./paymentParts.js";

// Who recorded a movement. The name is a copy taken at that moment, so it survives later account changes.
export interface Actor {
  uid: string;
  name: string | null;
}

// The screen a movement was made from. Null for debt payments stored before it was recorded.
export type CashOrigin = "counter" | "debts" | "stock" | "cash";

export interface CashTimelineRow {
  id: string;
  kind: "sale" | "job" | "debt_payment" | "expense" | "adjustment" | "cancellation";
  createdAt: string;
  description: string | null;
  method: string;
  // Signed: money out is negative. "account" rows are owed, not collected.
  amountCents: number;
  // Null for movements recorded before users were stored.
  user: string | null;
  origin: CashOrigin | null;
  source: { type: "sale" | "job" | "customer"; id: string } | null;
}

export interface StoredDoc {
  id: string;
  data: DocumentData;
}

// Every movement of a session in time order, one row per payment method, so a split sale has one row per part.
// The cash rows plus the opening amount add up to the expected cash of the session.
export function cashTimeline(input: {
  sales: StoredDoc[];
  customerPayments: StoredDoc[];
  cashMovements: StoredDoc[];
}): CashTimelineRow[] {
  const common = (data: DocumentData) => ({
    createdAt: data.createdAt as string,
    user: (data.createdBy as Actor | undefined)?.name ?? null,
  });

  const sales = input.sales.flatMap(({ id, data }): CashTimelineRow[] => {
    const jobId = data.jobId as string | undefined;
    const names = ((data.lines ?? []) as { name?: string; description?: string }[]).flatMap(
      (line) => line.name ?? line.description ?? [],
    );
    const source = jobId ? ({ type: "job", id: jobId } as const) : ({ type: "sale", id } as const);
    const rows = partsOf(data).map(
      (part): CashTimelineRow => ({
        id: `${id}:${part.method}`,
        kind: jobId ? "job" : "sale",
        description: names.join(", ") || null,
        method: part.method,
        amountCents: part.amountCents,
        origin: "counter",
        source,
        ...common(data),
      }),
    );
    if (data.status !== "cancelled") return rows;
    // The cash part of a cancellation is a stored cash movement (below), so only the other parts are derived here.
    const cancelled = rows
      .filter((row) => row.method !== "cash")
      .map(
        (row): CashTimelineRow => ({
          ...row,
          id: `${row.id}:cancelled`,
          kind: "cancellation",
          origin: "cash",
          description: data.cancelReason as string,
          amountCents: -row.amountCents,
          createdAt: data.cancelledAt as string,
          user: (data.cancelledBy as Actor | undefined)?.name ?? null,
        }),
      );
    return [...rows, ...cancelled];
  });

  const payments = input.customerPayments.map(
    ({ id, data }): CashTimelineRow => ({
      id,
      kind: "debt_payment",
      description: null,
      method: data.method as string,
      amountCents: data.amountCents as number,
      origin: (data.origin as CashOrigin | undefined) ?? null,
      source: { type: "customer", id: data.customerId as string },
      ...common(data),
    }),
  );

  const movements = input.cashMovements.map(({ id, data }): CashTimelineRow => {
    const cents = data.amountCents as number;
    const saleId = data.saleId as string | undefined;
    const jobId = data.jobId as string | undefined;
    return {
      id,
      kind: saleId ? "cancellation" : (data.type as "expense" | "adjustment"),
      description: (data.reason as string | undefined) ?? null,
      method: "cash",
      amountCents: data.type === "adjustment" && data.direction === "in" ? cents : -cents,
      origin: data.type === "expense" ? "stock" : "cash",
      source: jobId ? { type: "job", id: jobId } : saleId ? { type: "sale", id: saleId } : null,
      ...common(data),
    };
  });

  return [...sales, ...payments, ...movements].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function totalsByMethod(rows: CashTimelineRow[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const row of rows) totals[row.method] = (totals[row.method] ?? 0) + row.amountCents;
  return totals;
}
