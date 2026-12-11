// Parses a decimal amount typed by the user ("25", "25,5", "25,00" or "25.00") into integer cents.
// Returns null for anything else, including negatives and more than two decimals.
export function parseMoneyToCents(text: string): number | null {
  const normalized = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export const formatCents = (cents: number) => (cents / 100).toFixed(2);
