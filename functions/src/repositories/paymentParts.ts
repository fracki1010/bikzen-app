import { ApiError } from "../errors.js";

// One payment of a sale or a job charge: a method and the cents paid with it.
export interface PaymentPart {
  method: string;
  amountCents: number;
}

// Sales paid with one method keep that method as paymentMethod. Split sales store "mixed" and keep their parts.
export const MIXED = "mixed";

// Validates what the client sent and returns the parts to store. Without parts, a single method pays the whole total.
// With parts: each method once, whole positive cents, adding up to exactly the total.
export function resolvePaymentParts(
  allowed: readonly string[],
  totalCents: number,
  method: string | undefined,
  parts: PaymentPart[] | undefined,
): PaymentPart[] {
  const methodsText = `one of: ${allowed.join(", ")}`;
  if (parts === undefined) {
    if (method === undefined || !allowed.includes(method)) throw new ApiError(400, "VALIDATION", `paymentMethod must be ${methodsText}`);
    return [{ method, amountCents: totalCents }];
  }
  if (parts.length === 0) throw new ApiError(400, "VALIDATION", "payments must be a non-empty list");

  const seen = new Set<string>();
  for (const part of parts) {
    if (!allowed.includes(part.method)) throw new ApiError(400, "VALIDATION", `payment method must be ${methodsText}`);
    if (!Number.isSafeInteger(part.amountCents) || part.amountCents <= 0) {
      throw new ApiError(400, "VALIDATION", "each payment must be a positive whole number of cents");
    }
    if (seen.has(part.method)) throw new ApiError(400, "VALIDATION", "each payment method can appear only once");
    seen.add(part.method);
  }
  const sum = parts.reduce((total, part) => total + part.amountCents, 0);
  if (sum !== totalCents) throw new ApiError(400, "VALIDATION", "the payments must add up to the total");
  return parts.map(({ method, amountCents }) => ({ method, amountCents }));
}

// The fields stored on a sale so cash and customer balances can read them without parsing the parts.
export function paymentFields(parts: PaymentPart[]) {
  const sumOf = (method: string) =>
    parts.filter((part) => part.method === method).reduce((total, part) => total + part.amountCents, 0);
  return {
    paymentMethod: parts.length === 1 ? (parts[0]?.method ?? MIXED) : MIXED,
    payments: parts,
    cashCents: sumOf("cash"),
    accountCents: sumOf("account"),
  };
}

// Cents of a stored sale that went into the drawer.
export function cashCentsOf(sale: Record<string, unknown>): number {
  return sale.paymentMethod === MIXED ? (sale.cashCents as number) : (sale.totalCents as number);
}

// Cents of a stored sale that were left on the customer's account. A cancelled sale is no longer owed.
export function accountCentsOf(sale: Record<string, unknown>): number {
  if (sale.status === "cancelled") return 0;
  return sale.paymentMethod === MIXED ? (sale.accountCents as number) : (sale.totalCents as number);
}

// The parts of a stored sale by method. Sales stored before split payments have no parts; their total is one part.
export function partsOf(sale: Record<string, unknown>): PaymentPart[] {
  const stored = sale.payments as PaymentPart[] | undefined;
  if (stored) return stored;
  return [{ method: sale.paymentMethod as string, amountCents: sale.totalCents as number }];
}
