// Parses a decimal amount typed by the user ("25", "25,5", "25,00" or "25.00") into integer cents.
// Returns null for anything else, including negatives and more than two decimals.
export function parseMoneyToCents(text: string): number | null {
  const normalized = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

// Argentine format: thousands with a dot, decimals with a comma ("1.500,00").
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}${whole},${fraction}`;
}

// Amounts shown in lists and details carry the currency sign: "$ 1.500,00".
export const formatMoney = (cents: number) => `$ ${formatCents(cents)}`;

// Editable amount for an input: 2500 -> "25,00" (parseMoneyToCents reads it back).
export const toInputMoney = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
