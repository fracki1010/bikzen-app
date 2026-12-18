import { parseMoneyToCents } from "../catalog/money";

// One row of a split payment as the cashier types it: a method and the amount text.
export interface PaymentRow {
  method: string;
  amount: string;
}

export interface PaymentPart {
  method: string;
  amountCents: number;
}

export interface SplitState {
  // The parts to send when they are complete and valid, otherwise null.
  parts: PaymentPart[] | null;
  assignedCents: number;
  remainingCents: number;
  problem: string | null;
}

// Checks the rows against the total. Complete means: every amount is a positive price, each method appears once,
// and the amounts add up to exactly the total.
export function splitState(rows: PaymentRow[], totalCents: number): SplitState {
  const amounts = rows.map((row) => parseMoneyToCents(row.amount));
  const assignedCents = amounts.reduce<number>((sum, cents) => sum + (cents ?? 0), 0);
  const remainingCents = totalCents - assignedCents;

  let problem: string | null = null;
  if (amounts.some((cents) => cents === null || cents <= 0)) problem = "Cada parte necesita un monto mayor a cero.";
  else if (new Set(rows.map((row) => row.method)).size !== rows.length) problem = "Cada forma de pago puede usarse una sola vez.";
  else if (remainingCents < 0) problem = "Las partes superan el total.";

  const complete = problem === null && remainingCents === 0;
  const parts = complete ? rows.map((row, index) => ({ method: row.method, amountCents: amounts[index] ?? 0 })) : null;
  return { parts, assignedCents, remainingCents, problem };
}
