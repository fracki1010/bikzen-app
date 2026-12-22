import type { DocumentData } from "firebase-admin/firestore";
import { partsOf } from "./paymentParts.js";

// Who recorded a movement. The name is a copy taken at that moment, so it survives later account changes.
export interface Actor {
  uid: string;
  name: string | null;
}

export interface CashTimelineRow {
  id: string;
  kind: "sale" | "job" | "debt_payment" | "expense" | "adjustment";
  createdAt: string;
  description: string | null;
  method: string;
  // Signed: money out is negative. "account" rows are owed, not collected.
  amountCents: number;
  // Null for movements recorded before users were stored.
  user: string | null;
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
    return partsOf(data).map((part) => ({
      id: `${id}:${part.method}`,
      kind: jobId ? "job" : "sale",
      description: names.join(", ") || null,
      method: part.method,
      amountCents: part.amountCents,
      source: jobId ? { type: "job", id: jobId } : { type: "sale", id },
      ...common(data),
    }));
  });

  const payments = input.customerPayments.map(
    ({ id, data }): CashTimelineRow => ({
      id,
      kind: "debt_payment",
      description: null,
      method: data.method as string,
      amountCents: data.amountCents as number,
      source: { type: "customer", id: data.customerId as string },
      ...common(data),
    }),
  );

  const movements = input.cashMovements.map(({ id, data }): CashTimelineRow => {
    const cents = data.amountCents as number;
    return {
      id,
      kind: data.type as "expense" | "adjustment",
      description: (data.reason as string | undefined) ?? null,
      method: "cash",
      amountCents: data.type === "adjustment" && data.direction === "in" ? cents : -cents,
      source: null,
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
